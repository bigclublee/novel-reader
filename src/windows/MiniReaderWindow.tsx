import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ChevronLeft,
  ChevronRight,
  GripHorizontal,
  Home,
  Pin,
  PinOff,
  X,
} from 'lucide-react';
import { ImageLightbox } from '../features/reader/ImageLightbox';
import {
  computePageMetrics,
  hydrateEpubHtml,
  ratioToPage,
} from '../lib/pagination';
import { api, onAppEvent, toAssetUrl } from '../lib/tauri';
import { getTheme, hexToRgba } from '../lib/themes';
import {
  DEFAULT_SETTINGS,
  type AppSettings,
  type Book,
  type ChapterContent,
  type ChapterSummary,
} from '../types/models';

const WINDOW_LABEL = 'mini-reader';
const MIN_FONT_SIZE = 12;
const MAX_FONT_SIZE = 36;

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

export function MiniReaderWindow() {
  const [settings, setSettings] = useState<AppSettings>(DEFAULT_SETTINGS);
  const [activeBookId, setActiveBookId] = useState<string | null>(null);
  const [book, setBook] = useState<Book | null>(null);
  const [chapters, setChapters] = useState<ChapterSummary[]>([]);
  const [chapter, setChapter] = useState<ChapterContent | null>(null);
  const [currentChapter, setCurrentChapter] = useState<number>(0);
  const [loading, setLoading] = useState<boolean>(true);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [isHovered, setIsHovered] = useState<boolean>(false);
  const [pageState, setPageState] = useState<{
    currentPage: number;
    totalPages: number;
  }>({ currentPage: 0, totalPages: 1 });
  const [jumpToken, setJumpToken] = useState<number>(0);
  const [landOnLastPage, setLandOnLastPage] = useState<boolean>(false);
  const [lightboxImage, setLightboxImage] = useState<{
    src: string;
    caption?: string;
  } | null>(null);

  const pagedViewportRef = useRef<HTMLDivElement | null>(null);
  const wheelLockRef = useRef<number>(0);
  const currentRatioRef = useRef<number>(0);
  const progressTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const opacitySaveTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const activeBookIdRef = useRef<string | null>(null);
  const currentChapterRef = useRef<number>(0);
  const settingsRef = useRef<AppSettings>(settings);

  activeBookIdRef.current = activeBookId;
  currentChapterRef.current = currentChapter;
  settingsRef.current = settings;

  const clearPendingProgressSave = useCallback(() => {
    if (progressTimerRef.current !== null) {
      clearTimeout(progressTimerRef.current);
      progressTimerRef.current = null;
    }
  }, []);

  const scheduleProgressSave = useCallback(
    (bookId: string, chapterIndex: number, ratio: number) => {
      clearPendingProgressSave();
      progressTimerRef.current = setTimeout(() => {
        progressTimerRef.current = null;
        void api
          .updateProgress(bookId, chapterIndex, ratio, WINDOW_LABEL)
          .catch(() => {
            // Ignore transient save errors
          });
      }, 500);
    },
    [clearPendingProgressSave],
  );

  useEffect(() => {
    return () => {
      clearPendingProgressSave();
      if (opacitySaveTimerRef.current !== null) {
        clearTimeout(opacitySaveTimerRef.current);
      }
    };
  }, [clearPendingProgressSave]);

  const syncPageMetrics = useCallback((targetPage?: number) => {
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
      return;
    }
    setPageState({
      currentPage: metrics.currentPage,
      totalPages: metrics.totalPages,
    });
  }, []);

  const restorePaginatedPosition = useCallback(
    (useLastPage: boolean) => {
      const viewport = pagedViewportRef.current;
      if (!viewport) {
        return;
      }
      const metrics = computePageMetrics(
        viewport.scrollWidth,
        viewport.clientWidth,
        0,
      );
      const targetPage = useLastPage
        ? Math.max(0, metrics.totalPages - 1)
        : ratioToPage(currentRatioRef.current, metrics.totalPages);
      syncPageMetrics(targetPage);
    },
    [syncPageMetrics],
  );

  const loadChapter = useCallback(
    async (
      bookId: string,
      chapterIndex: number,
      ratio = 0,
      opts?: { landOnLast?: boolean; skipSave?: boolean },
    ) => {
      const content = await api.getChapterContent(bookId, chapterIndex);
      currentRatioRef.current = opts?.landOnLast ? 1 : ratio;
      setChapter(content);
      setCurrentChapter(content.index);
      setLandOnLastPage(Boolean(opts?.landOnLast));
      setJumpToken((prev) => prev + 1);
      if (!opts?.skipSave) {
        scheduleProgressSave(bookId, content.index, opts?.landOnLast ? 1 : ratio);
      }
    },
    [scheduleProgressSave],
  );

  // Initial settings + active book id load
  useEffect(() => {
    let active = true;

    async function init() {
      try {
        const [loadedSettings, initialBookId] = await Promise.all([
          api.getSettings().catch(() => DEFAULT_SETTINGS),
          api.getActiveBookId().catch(() => null),
        ]);
        if (!active) {
          return;
        }
        setSettings(loadedSettings);
        setActiveBookId(initialBookId);
        if (!initialBookId) {
          setLoading(false);
        }
      } catch {
        if (active) {
          setLoading(false);
        }
      }
    }

    void init();
    return () => {
      active = false;
    };
  }, []);

  // Load book metadata, chapters, and current chapter whenever activeBookId changes
  useEffect(() => {
    let cancelled = false;
    clearPendingProgressSave();

    if (!activeBookId) {
      setBook(null);
      setChapters([]);
      setChapter(null);
      setCurrentChapter(0);
      setErrorMessage(null);
      setLoading(false);
      return;
    }

    setLoading(true);
    setErrorMessage(null);

    async function loadActiveBook(targetId: string) {
      try {
        const [bookData, chapterList] = await Promise.all([
          api.getBook(targetId),
          api.getChapters(targetId),
        ]);
        if (cancelled) {
          return;
        }
        const startChapter = Math.max(
          0,
          Math.min(bookData.currentChapter, Math.max(0, chapterList.length - 1)),
        );
        const chapterData = await api.getChapterContent(targetId, startChapter);
        if (cancelled) {
          return;
        }
        currentRatioRef.current = bookData.progressRatio;
        setBook(bookData);
        setChapters(chapterList);
        setChapter(chapterData);
        setCurrentChapter(chapterData.index);
        setLandOnLastPage(false);
        setJumpToken((prev) => prev + 1);
      } catch (err) {
        if (!cancelled) {
          setErrorMessage(
            err instanceof Error ? err.message : '無法載入書籍內容',
          );
        }
      } finally {
        if (!cancelled) {
          setLoading(false);
        }
      }
    }

    void loadActiveBook(activeBookId);
    return () => {
      cancelled = true;
    };
  }, [activeBookId, clearPendingProgressSave]);

  // Restore paginated page index when chapter, jumpToken, or typography changes
  useEffect(() => {
    if (!chapter) {
      return;
    }
    restorePaginatedPosition(landOnLastPage);
  }, [
    chapter,
    jumpToken,
    landOnLastPage,
    settings.fontSize,
    settings.lineHeight,
    settings.paragraphSpacing,
    settings.pagePadding,
    settings.fontFamily,
    restorePaginatedPosition,
  ]);

  // Recalculate pages on window resize
  useEffect(() => {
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
  }, [restorePaginatedPosition, chapter]);

  // Cross-window event subscriptions
  useEffect(() => {
    let active = true;
    const unlisteners: Array<() => void> = [];

    const register = (promise: Promise<() => void>) => {
      void promise
        .then((fn) => {
          if (active) {
            unlisteners.push(fn);
          } else {
            fn();
          }
        })
        .catch(() => {
          // Ignore when event system is unavailable
        });
    };

    register(
      onAppEvent.activeBookChanged((payload) => {
        if (!active) {
          return;
        }
        setActiveBookId(payload.bookId);
      }),
    );

    register(
      onAppEvent.progressUpdated((payload) => {
        if (!active) {
          return;
        }
        if (
          payload.sourceWindow === WINDOW_LABEL ||
          payload.bookId !== activeBookIdRef.current
        ) {
          return;
        }
        clearPendingProgressSave();
        if (payload.chapterIndex !== currentChapterRef.current) {
          void loadChapter(
            payload.bookId,
            payload.chapterIndex,
            payload.progressRatio,
            { skipSave: true },
          ).catch(() => {});
        } else {
          currentRatioRef.current = payload.progressRatio;
          setLandOnLastPage(false);
          setJumpToken((prev) => prev + 1);
        }
      }),
    );

    register(
      onAppEvent.settingsUpdated((updated) => {
        if (active) {
          setSettings(updated);
        }
      }),
    );

    return () => {
      active = false;
      for (const fn of unlisteners) {
        fn();
      }
    };
  }, [clearPendingProgressSave, loadChapter]);

  // Window bounds persistence in Tauri runtime (debounced 400ms)
  useEffect(() => {
    if (typeof window === 'undefined' || !('__TAURI_INTERNALS__' in window)) {
      return;
    }

    let cancelled = false;
    const unlisteners: Array<() => void> = [];
    let boundsTimer: ReturnType<typeof setTimeout> | null = null;

    void import('@tauri-apps/api/window')
      .then(async ({ getCurrentWindow }) => {
        const win = getCurrentWindow();
        const scheduleSaveBounds = () => {
          if (boundsTimer !== null) {
            clearTimeout(boundsTimer);
          }
          boundsTimer = setTimeout(() => {
            boundsTimer = null;
            void Promise.all([
              win.outerPosition(),
              win.innerSize(),
              win.scaleFactor(),
            ])
              .then(([pos, size, scale]) => {
                if (cancelled) {
                  return;
                }
                const safeScale = scale > 0 ? scale : 1;
                return api.saveWindowBounds(WINDOW_LABEL, {
                  x: Math.round(pos.x / safeScale),
                  y: Math.round(pos.y / safeScale),
                  width: Math.max(1, Math.round(size.width / safeScale)),
                  height: Math.max(1, Math.round(size.height / safeScale)),
                });
              })
              .catch(() => {
                // Ignore transient bounds save errors
              });
          }, 400);
        };

        const [unlistenMove, unlistenResize] = await Promise.all([
          win.onMoved(scheduleSaveBounds),
          win.onResized(scheduleSaveBounds),
        ]);

        if (cancelled) {
          unlistenMove();
          unlistenResize();
        } else {
          unlisteners.push(unlistenMove, unlistenResize);
        }
      })
      .catch(() => {
        // Ignore when Tauri window API is unavailable
      });

    return () => {
      cancelled = true;
      if (boundsTimer !== null) {
        clearTimeout(boundsTimer);
      }
      for (const fn of unlisteners) {
        fn();
      }
    };
  }, []);

  const totalChapters =
    chapters.length || chapter?.totalChapters || book?.totalChapters || 1;
  const hasPrevChapter = currentChapter > 0;
  const hasNextChapter = currentChapter < totalChapters - 1;

  const handlePrevChapter = useCallback(
    (landOnLast = false) => {
      if (!activeBookId || !hasPrevChapter) {
        return;
      }
      void loadChapter(activeBookId, currentChapter - 1, landOnLast ? 1 : 0, {
        landOnLast,
      });
    },
    [activeBookId, currentChapter, hasPrevChapter, loadChapter],
  );

  const handleNextChapter = useCallback(() => {
    if (!activeBookId || !hasNextChapter) {
      return;
    }
    void loadChapter(activeBookId, currentChapter + 1, 0, {
      landOnLast: false,
    });
  }, [activeBookId, currentChapter, hasNextChapter, loadChapter]);

  const goToPage = useCallback(
    (nextPage: number) => {
      const viewport = pagedViewportRef.current;
      if (!viewport || !activeBookIdRef.current) {
        return;
      }
      const metrics = computePageMetrics(
        viewport.scrollWidth,
        viewport.clientWidth,
        viewport.scrollLeft,
      );
      if (nextPage < 0) {
        if (hasPrevChapter) {
          handlePrevChapter(true);
        }
        return;
      }
      if (nextPage >= metrics.totalPages) {
        if (hasNextChapter) {
          handleNextChapter();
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
      setLandOnLastPage(false);
      setPageState({
        currentPage: updated.currentPage,
        totalPages: updated.totalPages,
      });
      scheduleProgressSave(
        activeBookIdRef.current,
        currentChapterRef.current,
        updated.progressRatio,
      );
    },
    [hasPrevChapter, hasNextChapter, handlePrevChapter, handleNextChapter, scheduleProgressSave],
  );

  const goPrevPage = useCallback(() => {
    goToPage(pageState.currentPage - 1);
  }, [goToPage, pageState.currentPage]);

  const goNextPage = useCallback(() => {
    goToPage(pageState.currentPage + 1);
  }, [goToPage, pageState.currentPage]);

  const handleClose = useCallback(() => {
    void api.closeWindow(WINDOW_LABEL).catch(async () => {
      if (typeof window !== 'undefined' && '__TAURI_INTERNALS__' in window) {
        try {
          const { getCurrentWindow } = await import('@tauri-apps/api/window');
          await getCurrentWindow().close();
        } catch {
          // Ignore close errors
        }
      }
    });
  }, []);

  // Keyboard horizontal page navigation + Escape to close
  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.ctrlKey || event.metaKey || event.altKey) {
        return;
      }
      if (isEditableElement(event.target)) {
        return;
      }
      if (event.key === 'Escape' && !lightboxImage) {
        event.preventDefault();
        handleClose();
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
  }, [handleClose, goPrevPage, goNextPage, lightboxImage]);

  const handleToggleAlwaysOnTop = useCallback(() => {
    const nextPinned = !settingsRef.current.miniAlwaysOnTop;
    setSettings((prev) => ({ ...prev, miniAlwaysOnTop: nextPinned }));
    void api.setWindowAlwaysOnTop(WINDOW_LABEL, nextPinned).catch(() => {});
  }, []);

  const handleOpacityChange = useCallback((value: number) => {
    const clamped = Math.min(1, Math.max(0.3, value));
    const next: AppSettings = { ...settingsRef.current, miniOpacity: clamped };
    setSettings(next);
    if (opacitySaveTimerRef.current !== null) {
      clearTimeout(opacitySaveTimerRef.current);
    }
    opacitySaveTimerRef.current = setTimeout(() => {
      opacitySaveTimerRef.current = null;
      void api.saveSettings(next).catch(() => {});
    }, 250);
  }, []);

  const handleAdjustFontSize = useCallback((delta: number) => {
    const nextSize = Math.min(
      MAX_FONT_SIZE,
      Math.max(MIN_FONT_SIZE, settingsRef.current.fontSize + delta),
    );
    if (nextSize === settingsRef.current.fontSize) {
      return;
    }
    const next: AppSettings = { ...settingsRef.current, fontSize: nextSize };
    setSettings(next);
    void api.saveSettings(next).catch(() => {});
  }, []);

  // Pure TXT paragraphs (deduplicating repeated chapter title)
  const txtParagraphs = useMemo(() => {
    if (!chapter || chapter.format !== 'txt') {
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
  }, [chapter]);

  // Hydrated EPUB HTML (deduplicating repeated leading chapter heading)
  const hydratedHtml = useMemo(() => {
    if (!chapter || chapter.format !== 'epub') {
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
  }, [chapter]);

  const handleContentClick = useCallback(
    (event: React.MouseEvent<HTMLElement>) => {
      const target = event.target;
      if (target instanceof HTMLImageElement) {
        const src = target.getAttribute('src') || target.currentSrc;
        if (src) {
          event.stopPropagation();
          setLightboxImage({
            src,
            caption: target.getAttribute('alt') || undefined,
          });
        }
      }
    },
    [],
  );

  const handlePagedClick = useCallback(
    (event: React.MouseEvent<HTMLElement>) => {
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

  // Horizontal trackpad/wheel swipe only (no vertical wheel mis-triggers)
  const handlePagedWheel = useCallback(
    (event: React.WheelEvent<HTMLElement>) => {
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

  const theme = getTheme(settings.theme);
  const bgRgba = hexToRgba(theme.bgRgb, settings.miniOpacity);
  const showControls = isHovered || !activeBookId || loading || Boolean(errorMessage);
  const pagePadding = settings.pagePadding;
  const columnGap = pagePadding * 2;
  const hasPrevPageOrChapter = pageState.currentPage > 0 || hasPrevChapter;
  const hasNextPageOrChapter =
    pageState.currentPage < pageState.totalPages - 1 || hasNextChapter;

  return (
    <div
      data-testid="mini-reader-window"
      onMouseEnter={() => setIsHovered(true)}
      onMouseLeave={() => setIsHovered(false)}
      style={{
        backgroundColor: bgRgba,
        color: theme.text,
        borderColor: theme.border,
      }}
      className="flex h-screen w-screen flex-col overflow-hidden rounded-xl border shadow-xl select-text"
    >
      {/* Top Drag & Control Bar */}
      <header
        style={{ borderColor: theme.border }}
        className={`flex h-9 shrink-0 items-center justify-between gap-2 border-b px-2.5 text-xs transition-opacity duration-150 ${
          showControls ? 'opacity-100' : 'opacity-80 hover:opacity-100'
        }`}
      >
        <div
          data-tauri-drag-region
          className="flex h-full min-w-0 flex-1 cursor-move items-center gap-1.5 select-none"
        >
          <GripHorizontal
            data-tauri-drag-region
            className="h-3.5 w-3.5 shrink-0 opacity-55"
          />
          <span
            data-tauri-drag-region
            className="truncate font-semibold"
            title={book?.title ?? '迷你閱讀窗'}
          >
            {book?.title ?? '迷你閱讀窗'}
          </span>
          {chapter?.title && (
            <span
              data-tauri-drag-region
              style={{ color: theme.mutedText }}
              className="hidden truncate text-[11px] sm:inline"
              title={chapter.title}
            >
              · {chapter.title}
            </span>
          )}
        </div>

        <div className="flex shrink-0 items-center gap-1">
          <button
            type="button"
            onClick={handleToggleAlwaysOnTop}
            aria-label={settings.miniAlwaysOnTop ? '取消置頂' : '視窗置頂'}
            title={settings.miniAlwaysOnTop ? '取消置頂' : '視窗置頂'}
            className={`inline-flex items-center justify-center rounded p-1 transition hover:bg-current/10 ${
              settings.miniAlwaysOnTop ? 'opacity-100' : 'opacity-50'
            }`}
          >
            {settings.miniAlwaysOnTop ? (
              <Pin className="h-3.5 w-3.5" />
            ) : (
              <PinOff className="h-3.5 w-3.5" />
            )}
          </button>

          <input
            type="range"
            min={0.3}
            max={1.0}
            step={0.05}
            value={settings.miniOpacity}
            aria-label="背景透明度"
            title={`透明度 ${Math.round(settings.miniOpacity * 100)}%`}
            onChange={(e) => handleOpacityChange(Number(e.target.value))}
            className="h-1.5 w-14 cursor-pointer accent-amber-600"
          />

          <button
            type="button"
            onClick={() => handleAdjustFontSize(-1)}
            disabled={settings.fontSize <= MIN_FONT_SIZE}
            aria-label="縮小字體"
            title="縮小字體"
            className="rounded px-1.5 py-0.5 text-[11px] font-medium opacity-80 transition hover:bg-current/10 hover:opacity-100 disabled:opacity-35"
          >
            A-
          </button>
          <button
            type="button"
            onClick={() => handleAdjustFontSize(1)}
            disabled={settings.fontSize >= MAX_FONT_SIZE}
            aria-label="放大字體"
            title="放大字體"
            className="rounded px-1.5 py-0.5 text-[11px] font-medium opacity-80 transition hover:bg-current/10 hover:opacity-100 disabled:opacity-35"
          >
            A+
          </button>

          <button
            type="button"
            onClick={() => void api.focusMainWindow()}
            aria-label="返回主視窗"
            title="返回主視窗"
            className="inline-flex items-center justify-center rounded p-1 opacity-80 transition hover:bg-current/10 hover:opacity-100"
          >
            <Home className="h-3.5 w-3.5" />
          </button>

          <button
            type="button"
            onClick={handleClose}
            aria-label="關閉迷你視窗"
            title="關閉迷你視窗 (Esc)"
            className="inline-flex items-center justify-center rounded p-1 opacity-85 transition hover:bg-rose-500/20 hover:text-rose-500 hover:opacity-100"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      </header>

      {/* Horizontal Paginated Reading Area (matches main single-page layout) */}
      <main
        className="relative min-h-0 flex-1 overflow-hidden"
        onClick={handlePagedClick}
        onWheel={handlePagedWheel}
      >
        {loading ? (
          <div
            style={{ color: theme.mutedText }}
            className="flex h-full items-center justify-center text-xs"
          >
            載入中…
          </div>
        ) : !activeBookId ? (
          <div className="flex h-full flex-col items-center justify-center gap-3 text-center">
            <p className="text-sm font-medium opacity-85">
              請先在主視窗開啟一本小說
            </p>
            <button
              type="button"
              onClick={() => void api.focusMainWindow()}
              style={{ backgroundColor: theme.accent, color: '#FFFFFF' }}
              className="inline-flex items-center gap-1.5 rounded-lg px-3.5 py-1.5 text-xs font-medium transition hover:opacity-90"
            >
              <Home className="h-3.5 w-3.5" />
              <span>返回主視窗</span>
            </button>
          </div>
        ) : errorMessage ? (
          <div className="flex h-full flex-col items-center justify-center gap-2 text-center">
            <p className="text-xs opacity-80">{errorMessage}</p>
            <button
              type="button"
              onClick={() => void api.focusMainWindow()}
              className="rounded-lg border border-current/20 px-3 py-1 text-xs hover:bg-current/10"
            >
              返回主視窗
            </button>
          </div>
        ) : chapter ? (
          <div
            ref={pagedViewportRef}
            data-testid="mini-paged-viewport"
            className="h-full w-full overflow-hidden"
            style={{
              paddingBlock: `${pagePadding}px`,
              paddingInline: '0px',
            }}
          >
            <article
              data-testid="mini-paged-article"
              style={{
                fontFamily: settings.fontFamily,
                fontSize: `${settings.fontSize}px`,
                lineHeight: settings.lineHeight,
                color: theme.text,
                writingMode: 'horizontal-tb',
                height: '100%',
                marginInline: `${pagePadding}px`,
                columnCount: 1,
                columnGap: `${columnGap}px`,
                columnFill: 'auto',
                ['--reader-paragraph-spacing' as string]: `${settings.paragraphSpacing}px`,
              }}
            >
              <header
                style={{ borderColor: theme.border }}
                className="mb-4 break-after-avoid border-b pb-3"
              >
                <h1 className="text-xl font-semibold tracking-tight">
                  {chapter.title}
                </h1>
              </header>
              {chapter.format === 'epub' ? (
                <div
                  className="epub-content"
                  onClick={handleContentClick}
                  dangerouslySetInnerHTML={{ __html: hydratedHtml }}
                />
              ) : (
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
              )}
            </article>
          </div>
        ) : null}
      </main>

      {/* Bottom Page & Chapter Controls */}
      {activeBookId && chapter && (
        <footer
          style={{ borderColor: theme.border, color: theme.mutedText }}
          className={`flex h-9 shrink-0 items-center justify-between gap-2 border-t px-3 text-[11px] transition-opacity duration-150 ${
            showControls ? 'opacity-100' : 'opacity-80 hover:opacity-100'
          }`}
        >
          <div className="flex items-center gap-2 tabular-nums">
            <span>
              第 {currentChapter + 1} / {totalChapters} 章
            </span>
            <span>
              第 {pageState.currentPage + 1} / {pageState.totalPages} 頁
            </span>
          </div>

          <div className="flex items-center gap-1">
            <button
              type="button"
              disabled={!hasPrevPageOrChapter}
              onClick={goPrevPage}
              style={{ color: theme.text }}
              className="inline-flex items-center gap-0.5 rounded px-1.5 py-0.5 transition hover:bg-current/10 disabled:cursor-not-allowed disabled:opacity-35"
            >
              <ChevronLeft className="h-3 w-3" />
              <span>上一頁</span>
            </button>
            <button
              type="button"
              disabled={!hasNextPageOrChapter}
              onClick={goNextPage}
              style={{ color: theme.text }}
              className="inline-flex items-center gap-0.5 rounded px-1.5 py-0.5 transition hover:bg-current/10 disabled:cursor-not-allowed disabled:opacity-35"
            >
              <span>下一頁</span>
              <ChevronRight className="h-3 w-3" />
            </button>
            <span className="mx-0.5 opacity-30">|</span>
            <button
              type="button"
              disabled={!hasPrevChapter}
              onClick={() => handlePrevChapter(false)}
              style={{ color: theme.text }}
              className="rounded px-1.5 py-0.5 transition hover:bg-current/10 disabled:cursor-not-allowed disabled:opacity-35"
            >
              上一章
            </button>
            <button
              type="button"
              disabled={!hasNextChapter}
              onClick={handleNextChapter}
              style={{ color: theme.text }}
              className="rounded px-1.5 py-0.5 transition hover:bg-current/10 disabled:cursor-not-allowed disabled:opacity-35"
            >
              下一章
            </button>
          </div>
        </footer>
      )}

      <ImageLightbox
        src={lightboxImage?.src ?? null}
        caption={lightboxImage?.caption}
        onClose={() => setLightboxImage(null)}
      />
    </div>
  );
}

export default MiniReaderWindow;
