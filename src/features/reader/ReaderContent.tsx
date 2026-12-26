import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import {
  computePageMetrics,
  hydrateEpubHtml,
  ratioToPage,
} from '../../lib/pagination';
import { toAssetUrl } from '../../lib/tauri';
import type { ThemeDefinition } from '../../lib/themes';
import type { AppSettings, ChapterContent } from '../../types/models';

export interface ReaderContentProps {
  chapter: ChapterContent;
  totalChapters: number;
  settings: AppSettings;
  theme: ThemeDefinition;
  initialRatio: number;
  jumpToken: number;
  landOnLastPage?: boolean;
  onProgressChange: (ratio: number) => void;
  onPageMetricsChange?: (metrics: { currentPage: number; totalPages: number }) => void;
  onPrevChapter: (landOnLastPage?: boolean) => void;
  onNextChapter: () => void;
  onOpenImage: (src: string, caption?: string) => void;
}

function isEditableElement(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) {
    return false;
  }
  const tag = target.tagName;
  return (
    tag === 'INPUT' ||
    tag === 'TEXTAREA' ||
    tag === 'SELECT' ||
    target.isContentEditable
  );
}

export function ReaderContent({
  chapter,
  totalChapters,
  settings,
  theme,
  initialRatio,
  jumpToken,
  landOnLastPage = false,
  onProgressChange,
  onPageMetricsChange,
  onPrevChapter,
  onNextChapter,
  onOpenImage,
}: ReaderContentProps) {
  const scrollContainerRef = useRef<HTMLDivElement | null>(null);
  const pagedViewportRef = useRef<HTMLDivElement | null>(null);
  const wheelLockRef = useRef<number>(0);

  // Track live reading ratio so typography/mode/resize changes preserve position
  const currentRatioRef = useRef<number>(initialRatio);
  const lastJumpKeyRef = useRef<string>('');

  // Suppress onScroll reporting during programmatic scroll jumps to prevent sync feedback loops
  const programmaticScrollRef = useRef<boolean>(false);
  const programmaticTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const [pageState, setPageState] = useState<{ currentPage: number; totalPages: number }>({
    currentPage: 0,
    totalPages: 1,
  });

  const isPaginated = settings.readingMode !== 'scroll';
  const isDual = settings.readingMode === 'dual';
  const hasPrevChapter = chapter.index > 0;
  const hasNextChapter = chapter.index < totalChapters - 1;

  // Cleanup programmatic scroll timer on unmount
  useEffect(() => {
    return () => {
      if (programmaticTimerRef.current !== null) {
        clearTimeout(programmaticTimerRef.current);
        programmaticTimerRef.current = null;
      }
    };
  }, []);

  const beginProgrammaticScroll = useCallback(() => {
    programmaticScrollRef.current = true;
    if (programmaticTimerRef.current !== null) {
      clearTimeout(programmaticTimerRef.current);
    }
    programmaticTimerRef.current = setTimeout(() => {
      programmaticScrollRef.current = false;
      programmaticTimerRef.current = null;
    }, 120);
  }, []);

  // TXT paragraphs: pure text split on newlines, never mutating or highlighting character names
  const txtParagraphs = useMemo(() => {
    if (chapter.format !== 'txt') {
      return [];
    }
    const paragraphs = chapter.content
      .split(/\r?\n/)
      .map((line) => line.trim())
      .filter((line) => line.length > 0);
    const normalizedTitle = chapter.title.trim();
    if (
      normalizedTitle.length > 0 &&
      paragraphs.length > 1 &&
      paragraphs[0] === normalizedTitle
    ) {
      return paragraphs.slice(1);
    }
    return paragraphs;
  }, [chapter.content, chapter.format, chapter.title]);

  // EPUB hydrated HTML (deduplicating a leading heading that repeats chapter.title)
  const hydratedHtml = useMemo(() => {
    if (chapter.format !== 'epub') {
      return '';
    }
    let html = hydrateEpubHtml(
      chapter.content,
      (localPath) => toAssetUrl(localPath) ?? '',
    );
    const normalizedTitle = chapter.title.trim();
    if (normalizedTitle.length > 0) {
      const leadingHeadingMatch = html.match(
        /^\s*<(h[1-4]|p|div)\b[^>]*>([\s\S]*?)<\/\1>\s*/i,
      );
      if (leadingHeadingMatch) {
        const innerText = leadingHeadingMatch[2]
          .replace(/<[^>]+>/g, '')
          .replace(/\s+/g, ' ')
          .trim();
        if (innerText === normalizedTitle) {
          html = html.slice(leadingHeadingMatch[0].length);
        }
      }
    }
    return html;
  }, [chapter.content, chapter.format, chapter.title]);

  const handleContentClick = useCallback(
    (event: React.MouseEvent<HTMLElement>) => {
      const target = event.target;
      if (target instanceof HTMLImageElement) {
        const src = target.getAttribute('src') || target.currentSrc;
        if (src) {
          event.stopPropagation();
          const alt = target.getAttribute('alt') || undefined;
          onOpenImage(src, alt);
        }
      }
    },
    [onOpenImage],
  );

  // ---- Scroll Mode Logic ----
  useEffect(() => {
    if (isPaginated) {
      return;
    }
    const el = scrollContainerRef.current;
    if (!el) {
      return;
    }

    const jumpKey = `${chapter.index}:${jumpToken}`;
    const isExplicitJump = lastJumpKeyRef.current !== jumpKey;
    if (isExplicitJump) {
      lastJumpKeyRef.current = jumpKey;
      currentRatioRef.current = initialRatio;
    }

    const targetRatio = currentRatioRef.current;
    const maxScroll = Math.max(0, el.scrollHeight - el.clientHeight);

    beginProgrammaticScroll();
    el.scrollTop = maxScroll > 0 ? Math.round(targetRatio * maxScroll) : 0;
  }, [
    chapter.index,
    jumpToken,
    initialRatio,
    isPaginated,
    beginProgrammaticScroll,
  ]);

  const handleScrollModeScroll = useCallback(() => {
    if (programmaticScrollRef.current) {
      return;
    }
    const el = scrollContainerRef.current;
    if (!el) {
      return;
    }
    const maxScroll = el.scrollHeight - el.clientHeight;
    const ratio = maxScroll > 0 ? Math.min(1, Math.max(0, el.scrollTop / maxScroll)) : 0;
    currentRatioRef.current = ratio;
    onProgressChange(ratio);
  }, [onProgressChange]);

  // ---- Paginated Mode Logic ----
  const syncPageMetrics = useCallback(
    (targetPage?: number) => {
      const viewport = pagedViewportRef.current;
      if (!viewport) {
        return;
      }
      const metrics = computePageMetrics(
        viewport.scrollWidth,
        viewport.clientWidth,
        viewport.scrollLeft,
      );
      if (targetPage !== undefined) {
        const clamped = Math.min(metrics.totalPages - 1, Math.max(0, targetPage));
        viewport.scrollLeft = clamped * viewport.clientWidth;
        const nextMetrics = computePageMetrics(
          viewport.scrollWidth,
          viewport.clientWidth,
          viewport.scrollLeft,
        );
        setPageState({
          currentPage: nextMetrics.currentPage,
          totalPages: nextMetrics.totalPages,
        });
        onPageMetricsChange?.({
          currentPage: nextMetrics.currentPage,
          totalPages: nextMetrics.totalPages,
        });
        return;
      }
      setPageState({
        currentPage: metrics.currentPage,
        totalPages: metrics.totalPages,
      });
      onPageMetricsChange?.({
        currentPage: metrics.currentPage,
        totalPages: metrics.totalPages,
      });
    },
    [onPageMetricsChange],
  );

  const restorePaginatedPosition = useCallback(
    (useLastPage: boolean) => {
      const viewport = pagedViewportRef.current;
      if (!viewport) {
        return;
      }
      const metrics = computePageMetrics(viewport.scrollWidth, viewport.clientWidth, 0);
      const targetPage = useLastPage
        ? Math.max(0, metrics.totalPages - 1)
        : ratioToPage(currentRatioRef.current, metrics.totalPages);
      syncPageMetrics(targetPage);
    },
    [syncPageMetrics],
  );

  useEffect(() => {
    if (!isPaginated) {
      return;
    }
    const jumpKey = `${chapter.index}:${jumpToken}`;
    const isExplicitJump = lastJumpKeyRef.current !== jumpKey;
    if (isExplicitJump) {
      lastJumpKeyRef.current = jumpKey;
      currentRatioRef.current = landOnLastPage ? 1 : initialRatio;
    }

    restorePaginatedPosition(isExplicitJump && landOnLastPage);
  }, [
    isPaginated,
    chapter.index,
    jumpToken,
    initialRatio,
    landOnLastPage,
    settings.readingMode,
    settings.fontSize,
    settings.lineHeight,
    settings.paragraphSpacing,
    settings.pagePadding,
    settings.maxWidth,
    settings.fontFamily,
    restorePaginatedPosition,
  ]);

  // Observe viewport size changes (e.g. toggling right-side character panel or resizing window)
  useEffect(() => {
    if (!isPaginated) {
      return;
    }
    const viewport = pagedViewportRef.current;
    const handleResize = () => restorePaginatedPosition(false);

    window.addEventListener('resize', handleResize);

    let observer: ResizeObserver | null = null;
    if (viewport && typeof ResizeObserver !== 'undefined') {
      observer = new ResizeObserver(() => {
        restorePaginatedPosition(false);
      });
      observer.observe(viewport);
    }

    return () => {
      window.removeEventListener('resize', handleResize);
      observer?.disconnect();
    };
  }, [isPaginated, restorePaginatedPosition]);

  const goToPage = useCallback(
    (nextPage: number) => {
      const viewport = pagedViewportRef.current;
      if (!viewport) {
        return;
      }
      const metrics = computePageMetrics(
        viewport.scrollWidth,
        viewport.clientWidth,
        viewport.scrollLeft,
      );
      if (nextPage < 0) {
        if (hasPrevChapter) {
          onPrevChapter(true);
        }
        return;
      }
      if (nextPage >= metrics.totalPages) {
        if (hasNextChapter) {
          onNextChapter();
        }
        return;
      }
      viewport.scrollLeft = nextPage * viewport.clientWidth;
      const updated = computePageMetrics(
        viewport.scrollWidth,
        viewport.clientWidth,
        viewport.scrollLeft,
      );
      currentRatioRef.current = updated.progressRatio;
      setPageState({
        currentPage: updated.currentPage,
        totalPages: updated.totalPages,
      });
      onPageMetricsChange?.({
        currentPage: updated.currentPage,
        totalPages: updated.totalPages,
      });
      onProgressChange(updated.progressRatio);
    },
    [hasPrevChapter, hasNextChapter, onPrevChapter, onNextChapter, onPageMetricsChange, onProgressChange],
  );

  const goPrevPage = useCallback(() => {
    goToPage(pageState.currentPage - 1);
  }, [goToPage, pageState.currentPage]);

  const goNextPage = useCallback(() => {
    goToPage(pageState.currentPage + 1);
  }, [goToPage, pageState.currentPage]);

  // Keyboard navigation in paginated (左右翻頁) mode: only horizontal keys turn pages
  useEffect(() => {
    if (!isPaginated) {
      return;
    }
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.ctrlKey || event.metaKey || event.altKey) {
        return;
      }
      if (isEditableElement(event.target)) {
        return;
      }
      if (event.key === 'ArrowLeft') {
        event.preventDefault();
        goPrevPage();
      } else if (event.key === 'ArrowRight' || event.key === ' ') {
        event.preventDefault();
        goNextPage();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isPaginated, goPrevPage, goNextPage]);

  const handlePagedClick = useCallback(
    (event: React.MouseEvent<HTMLDivElement>) => {
      // Allow image lightbox click first
      const target = event.target as HTMLElement | null;
      if (target instanceof HTMLImageElement) {
        handleContentClick(event);
        return;
      }
      if (target?.closest('button, a, input, textarea, select')) {
        return;
      }
      const selection = window.getSelection?.();
      if (selection && selection.toString().trim().length > 0) {
        return;
      }
      const rect = event.currentTarget.getBoundingClientRect();
      if (rect.width <= 0) {
        return;
      }
      const relativeX = (event.clientX - rect.left) / rect.width;
      if (relativeX <= 0.25) {
        goPrevPage();
      } else if (relativeX >= 0.75) {
        goNextPage();
      }
    },
    [goPrevPage, goNextPage, handleContentClick],
  );

  // Only horizontal wheel/trackpad swipes flip pages in 左右翻頁 mode;
  // ignore vertical scroll wheel (deltaY) to prevent accidental page turns.
  const handlePagedWheel = useCallback(
    (event: React.WheelEvent<HTMLDivElement>) => {
      if (Math.abs(event.deltaX) <= Math.abs(event.deltaY)) {
        return;
      }
      if (Math.abs(event.deltaX) < 24) {
        return;
      }
      const now = Date.now();
      if (now - wheelLockRef.current < 220) {
        return;
      }
      wheelLockRef.current = now;
      if (event.deltaX > 0) {
        goNextPage();
      } else {
        goPrevPage();
      }
    },
    [goNextPage, goPrevPage],
  );

  const typographyStyle: React.CSSProperties = {
    fontFamily: settings.fontFamily,
    fontSize: `${settings.fontSize}px`,
    lineHeight: settings.lineHeight,
    color: theme.text,
    writingMode: 'horizontal-tb',
    ['--reader-paragraph-spacing' as string]: `${settings.paragraphSpacing}px`,
  };

  const renderChapterBody = () => {
    if (chapter.format === 'epub') {
      return (
        <div
          className="epub-content"
          onClick={handleContentClick}
          dangerouslySetInnerHTML={{ __html: hydratedHtml }}
        />
      );
    }

    return (
      <div>
        {txtParagraphs.map((paragraph, idx) => (
          <p
            key={idx}
            style={{
              textIndent: '2em',
              marginBottom: `${settings.paragraphSpacing}px`,
            }}
          >
            {paragraph}
          </p>
        ))}
      </div>
    );
  };

  if (!isPaginated) {
    return (
      <div
        ref={scrollContainerRef}
        data-testid="reader-scroll-container"
        onScroll={handleScrollModeScroll}
        style={{ backgroundColor: theme.surface, color: theme.text }}
        className="flex-1 overflow-y-auto px-4 py-5 sm:px-6"
      >
        <article
          style={{
            ...typographyStyle,
            backgroundColor: theme.bg,
            borderColor: theme.border,
            maxWidth: `${settings.maxWidth}px`,
            padding: `${settings.pagePadding}px`,
          }}
          className="mx-auto min-h-full rounded-xl border shadow-sm"
        >
          <header
            style={{ borderColor: theme.border }}
            className="mb-6 border-b pb-4"
          >
            <h1 className="text-2xl font-semibold tracking-tight">{chapter.title}</h1>
          </header>

          {renderChapterBody()}

          <footer
            style={{ borderColor: theme.border }}
            className="mt-12 flex items-center justify-between border-t pt-6"
          >
            <button
              type="button"
              disabled={!hasPrevChapter}
              onClick={() => onPrevChapter(false)}
              style={{
                borderColor: theme.border,
                backgroundColor: theme.surface,
                color: theme.text,
              }}
              className="inline-flex items-center gap-1.5 rounded-lg border px-4 py-2 text-sm font-medium transition hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-40"
            >
              <ChevronLeft className="h-4 w-4" />
              <span>上一章</span>
            </button>
            <button
              type="button"
              disabled={!hasNextChapter}
              onClick={onNextChapter}
              style={{
                borderColor: theme.border,
                backgroundColor: theme.surface,
                color: theme.text,
              }}
              className="inline-flex items-center gap-1.5 rounded-lg border px-4 py-2 text-sm font-medium transition hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-40"
            >
              <span>下一章</span>
              <ChevronRight className="h-4 w-4" />
            </button>
          </footer>
        </article>
      </div>
    );
  }

  // Paginated Mode (single / dual):
  // Paper card constrains width (maxWidth in single mode; up to 2x maxWidth in dual mode)
  // so single-page mode stays a comfortable book page instead of stretching across ultra-wide monitors.
  // viewport has vertical-only padding (paddingInline: 0) while <article> uses
  // marginInline: P and columnGap: 2*P so every page/spread stride equals viewport.clientWidth exactly.
  const columnGap = settings.pagePadding * 2;
  const pageCardMaxWidth = isDual
    ? Math.min(settings.maxWidth * 2, 1440)
    : settings.maxWidth;

  return (
    <div
      style={{ backgroundColor: theme.surface, color: theme.text }}
      className="relative flex flex-1 flex-col overflow-hidden px-4 py-4 select-text sm:px-6"
      onClick={handlePagedClick}
      onWheel={handlePagedWheel}
      data-reading-mode={settings.readingMode}
    >
      <div
        data-testid="reader-paged-card"
        style={{
          backgroundColor: theme.bg,
          borderColor: theme.border,
          maxWidth: `${pageCardMaxWidth}px`,
        }}
        className="relative mx-auto flex h-full w-full flex-col overflow-hidden rounded-xl border shadow-sm"
      >
        {/* Subtle center book-spine divider shadow in dual-page spread mode */}
        {isDual && (
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-y-4 left-1/2 z-10 w-8 -translate-x-1/2"
            style={{
              background: theme.isDark
                ? 'linear-gradient(90deg, transparent 0%, rgba(0,0,0,0.45) 50%, transparent 100%)'
                : 'linear-gradient(90deg, transparent 0%, rgba(0,0,0,0.08) 50%, transparent 100%)',
            }}
          />
        )}

        <div
          ref={pagedViewportRef}
          data-testid="reader-paged-viewport"
          className="h-full w-full flex-1 overflow-hidden"
          style={{
            paddingBlock: `${settings.pagePadding}px`,
            paddingInline: '0px',
          }}
        >
          <article
            data-testid="reader-paged-article"
            style={{
              ...typographyStyle,
              height: '100%',
              marginInline: `${settings.pagePadding}px`,
              columnCount: isDual ? 2 : 1,
              columnGap: `${columnGap}px`,
              columnFill: 'auto',
            }}
          >
            <header
              style={{ borderColor: theme.border }}
              className="mb-4 break-after-avoid border-b pb-3"
            >
              <h1 className="text-xl font-semibold tracking-tight">{chapter.title}</h1>
            </header>

            {renderChapterBody()}
          </article>
        </div>
      </div>
    </div>
  );
}
