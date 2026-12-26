import { useCallback, useEffect, useRef, useState } from 'react';
import { AlertTriangle, ArrowLeft, ChevronLeft, ChevronRight } from 'lucide-react';
import { api, onAppEvent } from '../../lib/tauri';
import { getTheme } from '../../lib/themes';
import type {
  AppSettings,
  Book,
  Bookmark,
  ChapterContent,
  ChapterSummary,
} from '../../types/models';
import { CharacterPanel } from '../characters/CharacterPanel';
import { ImageLightbox } from './ImageLightbox';
import { ReaderContent } from './ReaderContent';
import { ReaderToolbar } from './ReaderToolbar';
import { TocBookmarkDrawer } from './TocBookmarkDrawer';
import { TypographyPopover } from './TypographyPopover';

export interface ReaderViewProps {
  bookId: string;
  settings: AppSettings;
  onUpdateSettings: (next: AppSettings) => void;
  onBackToShelf: () => void;
  renderCharacterPanel?: (opts: {
    bookId: string;
    onClose: () => void;
    onPopOut: () => void;
  }) => React.ReactNode;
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

const LEFT_WIDTH_KEY = 'novel-reader:left-col-width';
const RIGHT_WIDTH_KEY = 'novel-reader:right-col-width';
const DEFAULT_LEFT_WIDTH = 230;
const DEFAULT_RIGHT_WIDTH = 270;
const MIN_SIDE_WIDTH = 180;
const MAX_SIDE_WIDTH = 440;

function loadStoredWidth(key: string, fallback: number): number {
  if (typeof window === 'undefined') {
    return fallback;
  }
  try {
    const raw = window.localStorage.getItem(key);
    const parsed = raw ? Number(raw) : NaN;
    if (Number.isFinite(parsed)) {
      return Math.min(MAX_SIDE_WIDTH, Math.max(MIN_SIDE_WIDTH, Math.round(parsed)));
    }
  } catch {
    // Ignore storage errors
  }
  return fallback;
}

export function ReaderView({
  bookId,
  settings,
  onUpdateSettings,
  onBackToShelf,
  renderCharacterPanel,
}: ReaderViewProps) {
  const theme = getTheme(settings.theme);

  const [book, setBook] = useState<Book | null>(null);
  const [chapters, setChapters] = useState<ChapterSummary[]>([]);
  const [chapter, setChapter] = useState<ChapterContent | null>(null);
  const [bookmarks, setBookmarks] = useState<Bookmark[]>([]);
  const [currentChapter, setCurrentChapter] = useState<number>(0);
  const [progressRatio, setProgressRatio] = useState<number>(0);
  const [initialRatio, setInitialRatio] = useState<number>(0);
  const [jumpToken, setJumpToken] = useState<number>(0);
  const [landOnLastPage, setLandOnLastPage] = useState<boolean>(false);
  const [pageMetrics, setPageMetrics] = useState<{
    currentPage: number;
    totalPages: number;
  }>({ currentPage: 0, totalPages: 1 });

  const [loading, setLoading] = useState<boolean>(true);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [toastError, setToastError] = useState<string | null>(null);

  // Three-column desktop layout by default: Left (作品章節) / Center (閱讀頁面) / Right (人物對照)
  const [tocOpen, setTocOpen] = useState<boolean>(true);
  const [typographyOpen, setTypographyOpen] = useState<boolean>(false);
  const [characterPanelOpen, setCharacterPanelOpen] = useState<boolean>(true);
  const [leftWidth, setLeftWidth] = useState<number>(() =>
    loadStoredWidth(LEFT_WIDTH_KEY, DEFAULT_LEFT_WIDTH),
  );
  const [rightWidth, setRightWidth] = useState<number>(() =>
    loadStoredWidth(RIGHT_WIDTH_KEY, DEFAULT_RIGHT_WIDTH),
  );
  const [draggingSide, setDraggingSide] = useState<'left' | 'right' | null>(null);
  const [lightboxImage, setLightboxImage] = useState<{
    src: string;
    caption?: string;
  } | null>(null);

  const saveTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const currentChapterRef = useRef<number>(0);

  currentChapterRef.current = currentChapter;

  const clearPendingSave = useCallback(() => {
    if (saveTimerRef.current !== null) {
      clearTimeout(saveTimerRef.current);
      saveTimerRef.current = null;
    }
  }, []);

  const scheduleProgressSave = useCallback(
    (chapterIndex: number, ratio: number) => {
      clearPendingSave();
      saveTimerRef.current = setTimeout(() => {
        saveTimerRef.current = null;
        void api.updateProgress(bookId, chapterIndex, ratio, 'main').catch(() => {
          // Silently ignore transient save errors
        });
      }, 500);
    },
    [bookId, clearPendingSave],
  );

  useEffect(() => {
    return () => {
      clearPendingSave();
    };
  }, [clearPendingSave]);

  const loadChapter = useCallback(
    async (
      chapterIndex: number,
      ratio = 0,
      opts?: { landOnLast?: boolean; skipSave?: boolean },
    ) => {
      const content = await api.getChapterContent(bookId, chapterIndex);
      setChapter(content);
      setCurrentChapter(content.index);
      setProgressRatio(ratio);
      setInitialRatio(ratio);
      setLandOnLastPage(Boolean(opts?.landOnLast));
      setJumpToken((prev) => prev + 1);
      if (!opts?.skipSave) {
        scheduleProgressSave(content.index, ratio);
      }
    },
    [bookId, scheduleProgressSave],
  );

  // Initial load for bookId
  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setErrorMessage(null);
    clearPendingSave();

    async function init() {
      try {
        const openedBook = await api.openBook(bookId);
        if (cancelled) {
          return;
        }
        const [chapterList, bookmarkList] = await Promise.all([
          api.getChapters(bookId),
          api.listBookmarks(bookId),
        ]);
        if (cancelled) {
          return;
        }
        const startChapter = Math.max(
          0,
          Math.min(
            openedBook.currentChapter,
            Math.max(0, chapterList.length - 1),
          ),
        );
        const firstContent = await api.getChapterContent(bookId, startChapter);
        if (cancelled) {
          return;
        }

        setBook(openedBook);
        setChapters(chapterList);
        setBookmarks(bookmarkList);
        setChapter(firstContent);
        setCurrentChapter(firstContent.index);
        setProgressRatio(openedBook.progressRatio);
        setInitialRatio(openedBook.progressRatio);
        setLandOnLastPage(false);
        setJumpToken((prev) => prev + 1);
      } catch (err) {
        if (!cancelled) {
          const msg =
            err instanceof Error ? err.message : String(err || '無法開啟書籍檔案');
          setErrorMessage(msg);
        }
      } finally {
        if (!cancelled) {
          setLoading(false);
        }
      }
    }

    void init();
    return () => {
      cancelled = true;
    };
  }, [bookId, clearPendingSave]);

  // Subscribe to cross-window progress updates
  useEffect(() => {
    let unlisten: (() => void) | null = null;
    let active = true;

    void onAppEvent
      .progressUpdated((payload) => {
        if (!active) {
          return;
        }
        if (payload.bookId !== bookId || payload.sourceWindow === 'main') {
          return;
        }
        clearPendingSave();
        if (payload.chapterIndex !== currentChapterRef.current) {
          void loadChapter(payload.chapterIndex, payload.progressRatio, {
            skipSave: true,
          }).catch(() => {});
        } else {
          setProgressRatio(payload.progressRatio);
          setInitialRatio(payload.progressRatio);
          setLandOnLastPage(false);
          setJumpToken((prev) => prev + 1);
        }
      })
      .then((fn) => {
        if (active) {
          unlisten = fn;
        } else {
          fn();
        }
      });

    return () => {
      active = false;
      unlisten?.();
    };
  }, [bookId, clearPendingSave, loadChapter]);

  // Keyboard shortcut 'C' to toggle character reference panel
  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.ctrlKey || event.metaKey || event.altKey) {
        return;
      }
      if (isEditableElement(event.target)) {
        return;
      }
      if (event.key === 'c' || event.key === 'C') {
        event.preventDefault();
        setCharacterPanelOpen((prev) => !prev);
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, []);

  const handleProgressChange = useCallback(
    (ratio: number) => {
      setProgressRatio(ratio);
      scheduleProgressSave(currentChapterRef.current, ratio);
    },
    [scheduleProgressSave],
  );

  const handleSelectChapter = useCallback(
    (chapterIndex: number) => {
      void loadChapter(chapterIndex, 0, { landOnLast: false });
    },
    [loadChapter],
  );

  const handlePrevChapter = useCallback(
    (landOnLast = false) => {
      if (currentChapterRef.current <= 0) {
        return;
      }
      void loadChapter(currentChapterRef.current - 1, landOnLast ? 1 : 0, {
        landOnLast,
      });
    },
    [loadChapter],
  );

  const handleNextChapter = useCallback(() => {
    const total = chapters.length || chapter?.totalChapters || 0;
    if (currentChapterRef.current >= total - 1) {
      return;
    }
    void loadChapter(currentChapterRef.current + 1, 0, { landOnLast: false });
  }, [chapters.length, chapter?.totalChapters, loadChapter]);

  const handleChangeEncoding = useCallback(
    async (encoding: string) => {
      const updated = await api.updateBookEncoding(bookId, encoding);
      setBook(updated);
      const chapterList = await api.getChapters(bookId);
      setChapters(chapterList);
      const safeIndex = Math.min(
        currentChapterRef.current,
        Math.max(0, chapterList.length - 1),
      );
      await loadChapter(safeIndex, 0, { skipSave: true });
    },
    [bookId, loadChapter],
  );

  const handleAddBookmark = useCallback(
    async (note: string) => {
      const chapterTitle =
        chapter?.title ||
        chapters[currentChapterRef.current]?.title ||
        `第 ${currentChapterRef.current + 1} 章`;
      const created = await api.addBookmark({
        bookId,
        chapterIndex: currentChapterRef.current,
        chapterTitle,
        progressRatio,
        note,
      });
      setBookmarks((prev) => [created, ...prev]);
    },
    [bookId, chapter?.title, chapters, progressRatio],
  );

  const handleDeleteBookmark = useCallback(async (bookmarkId: string) => {
    await api.deleteBookmark(bookmarkId);
    setBookmarks((prev) => prev.filter((item) => item.id !== bookmarkId));
  }, []);

  const handleJumpBookmark = useCallback(
    (bookmark: Bookmark) => {
      void loadChapter(bookmark.chapterIndex, bookmark.progressRatio, {
        landOnLast: false,
      });
    },
    [loadChapter],
  );

  const dragStartXRef = useRef<number>(0);
  const dragStartWidthRef = useRef<number>(0);

  const startResize = useCallback(
    (side: 'left' | 'right', event: React.MouseEvent<HTMLDivElement>) => {
      event.preventDefault();
      dragStartXRef.current = event.clientX;
      dragStartWidthRef.current = side === 'left' ? leftWidth : rightWidth;
      setDraggingSide(side);
    },
    [leftWidth, rightWidth],
  );

  useEffect(() => {
    if (!draggingSide) {
      return;
    }

    const handleMouseMove = (event: MouseEvent) => {
      const delta = event.clientX - dragStartXRef.current;
      if (draggingSide === 'left') {
        const next = Math.min(
          MAX_SIDE_WIDTH,
          Math.max(MIN_SIDE_WIDTH, dragStartWidthRef.current + delta),
        );
        setLeftWidth(next);
      } else {
        const next = Math.min(
          MAX_SIDE_WIDTH,
          Math.max(MIN_SIDE_WIDTH, dragStartWidthRef.current - delta),
        );
        setRightWidth(next);
      }
    };

    const handleMouseUp = () => {
      setDraggingSide(null);
    };

    document.body.style.cursor = 'col-resize';
    document.body.style.userSelect = 'none';
    window.addEventListener('mousemove', handleMouseMove);
    window.addEventListener('mouseup', handleMouseUp);

    return () => {
      document.body.style.cursor = '';
      document.body.style.userSelect = '';
      window.removeEventListener('mousemove', handleMouseMove);
      window.removeEventListener('mouseup', handleMouseUp);
    };
  }, [draggingSide]);

  useEffect(() => {
    try {
      window.localStorage.setItem(LEFT_WIDTH_KEY, String(leftWidth));
    } catch {
      // Ignore storage errors
    }
  }, [leftWidth]);

  useEffect(() => {
    try {
      window.localStorage.setItem(RIGHT_WIDTH_KEY, String(rightWidth));
    } catch {
      // Ignore storage errors
    }
  }, [rightWidth]);

  const handleOpenMiniReader = useCallback(() => {
    setToastError(null);
    void api.openMiniReader(false).catch((err) => {
      setToastError(
        err instanceof Error ? `無法開啟迷你懸浮窗：${err.message}` : '無法開啟迷你懸浮窗',
      );
    });
  }, []);

  const handleOpenCharacterFloat = useCallback(() => {
    setToastError(null);
    void api.openCharacterFloat().catch((err) => {
      setToastError(
        err instanceof Error ? `無法開啟人物懸浮窗：${err.message}` : '無法開啟人物懸浮窗',
      );
    });
  }, []);

  const handleAdjustFontSize = useCallback(
    (delta: number) => {
      const nextSize = Math.min(36, Math.max(12, settings.fontSize + delta));
      if (nextSize !== settings.fontSize) {
        onUpdateSettings({ ...settings, fontSize: nextSize });
      }
    },
    [onUpdateSettings, settings],
  );

  const handleOpenImage = useCallback((src: string, caption?: string) => {
    setLightboxImage({ src, caption });
  }, []);

  // Error / missing file recovery state
  if (errorMessage) {
    return (
      <div
        style={{ backgroundColor: theme.bg, color: theme.text }}
        className="flex h-screen flex-col items-center justify-center p-8 text-center"
      >
        <div
          style={{
            backgroundColor: theme.surface,
            borderColor: theme.border,
          }}
          className="max-w-md rounded-xl border p-6 shadow-sm"
        >
          <AlertTriangle className="mx-auto mb-3 h-10 w-10 text-amber-500" />
          <h2 className="mb-2 text-lg font-semibold">無法載入書籍</h2>
          <p style={{ color: theme.mutedText }} className="mb-5 text-sm">
            {errorMessage}
          </p>
          <button
            type="button"
            onClick={onBackToShelf}
            style={{ backgroundColor: theme.accent, color: '#FFFFFF' }}
            className="inline-flex items-center gap-1.5 rounded-lg px-4 py-2 text-sm font-medium transition hover:opacity-90"
          >
            <ArrowLeft className="h-4 w-4" />
            <span>返回書架</span>
          </button>
        </div>
      </div>
    );
  }

  const totalChapters = chapters.length || chapter?.totalChapters || book?.totalChapters || 1;
  const hasPrevChapter = currentChapter > 0;
  const hasNextChapter = currentChapter < totalChapters - 1;
  const isPaginated = settings.readingMode !== 'scroll';
  const overallProgressPercent =
    totalChapters > 0
      ? Math.min(
          100,
          Math.max(
            0,
            Math.round(((currentChapter + progressRatio) / totalChapters) * 100),
          ),
        )
      : 0;

  return (
    <div
      style={{ backgroundColor: theme.surface, color: theme.text }}
      className="flex h-screen flex-col overflow-hidden"
    >
      <ReaderToolbar
        bookTitle={book?.title ?? '載入中...'}
        chapterTitle={chapter?.title ?? ''}
        chapters={chapters}
        currentChapter={currentChapter}
        fontSize={settings.fontSize}
        theme={theme}
        tocOpen={tocOpen}
        typographyOpen={typographyOpen}
        characterPanelOpen={characterPanelOpen}
        onBackToShelf={onBackToShelf}
        onSelectChapter={handleSelectChapter}
        onAdjustFontSize={handleAdjustFontSize}
        onToggleToc={() => setTocOpen((prev) => !prev)}
        onToggleTypography={() => setTypographyOpen((prev) => !prev)}
        onToggleCharacterPanel={() => setCharacterPanelOpen((prev) => !prev)}
        onOpenMiniReader={handleOpenMiniReader}
      />

      {toastError && (
        <div className="flex shrink-0 items-center justify-between border-b border-rose-500/30 bg-rose-500/10 px-4 py-1.5 text-xs text-rose-600">
          <span>{toastError}</span>
          <button
            type="button"
            onClick={() => setToastError(null)}
            className="ml-3 underline hover:opacity-80"
          >
            關閉
          </button>
        </div>
      )}

      {/* Three-column workspace: Left (作品章節) / Center (閱讀頁面) / Right (人物對照) */}
      <div className="relative flex min-h-0 flex-1 overflow-hidden">
        <TocBookmarkDrawer
          open={tocOpen}
          width={leftWidth}
          theme={theme}
          chapters={chapters}
          currentChapter={currentChapter}
          bookmarks={bookmarks}
          currentProgressRatio={progressRatio}
          onSelectChapter={handleSelectChapter}
          onAddBookmark={handleAddBookmark}
          onJumpBookmark={handleJumpBookmark}
          onDeleteBookmark={handleDeleteBookmark}
          onClose={() => setTocOpen(false)}
        />

        {tocOpen && (
          <div
            role="separator"
            aria-orientation="vertical"
            aria-label="調整左側章節欄寬度"
            onMouseDown={(e) => startResize('left', e)}
            title="拖曳調整章節欄寬度"
            className={`group relative z-10 w-1.5 shrink-0 cursor-col-resize transition-colors ${
              draggingSide === 'left' ? 'bg-amber-600/50' : 'hover:bg-amber-600/35'
            }`}
          />
        )}

        {/* Center Reading Column */}
        <div className="flex min-w-0 flex-1 flex-col overflow-hidden">
          {loading || !chapter ? (
            <div
              style={{ color: theme.mutedText }}
              className="flex flex-1 items-center justify-center text-sm"
            >
              正在載入章節內容...
            </div>
          ) : (
            <ReaderContent
              chapter={chapter}
              totalChapters={totalChapters}
              settings={settings}
              theme={theme}
              initialRatio={initialRatio}
              jumpToken={jumpToken}
              landOnLastPage={landOnLastPage}
              onProgressChange={handleProgressChange}
              onPageMetricsChange={setPageMetrics}
              onPrevChapter={handlePrevChapter}
              onNextChapter={handleNextChapter}
              onOpenImage={handleOpenImage}
            />
          )}

          {/* Bottom Progress & Chapter Bar */}
          <footer
            style={{
              backgroundColor: theme.surface,
              color: theme.mutedText,
              borderColor: theme.border,
            }}
            className="flex h-10 shrink-0 items-center justify-between gap-4 border-t px-4 text-xs"
          >
            <button
              type="button"
              disabled={!hasPrevChapter}
              onClick={() => handlePrevChapter(false)}
              style={{
                borderColor: theme.border,
                backgroundColor: theme.bg,
                color: theme.text,
              }}
              className="inline-flex shrink-0 items-center gap-1 rounded-md border px-2.5 py-1 transition hover:opacity-85 disabled:cursor-not-allowed disabled:opacity-40"
            >
              <ChevronLeft className="h-3.5 w-3.5" />
              <span>上一章</span>
            </button>

            <div className="flex min-w-0 flex-1 items-center gap-3">
              <span className="shrink-0 tabular-nums">
                第 {currentChapter + 1} / {totalChapters} 章
              </span>
              {isPaginated && (
                <span className="shrink-0 tabular-nums">
                  第 {pageMetrics.currentPage + 1} / {pageMetrics.totalPages} 頁
                </span>
              )}
              <div
                style={{ backgroundColor: theme.border }}
                className="hidden h-1.5 flex-1 overflow-hidden rounded-full sm:block"
              >
                <div
                  style={{
                    width: `${overallProgressPercent}%`,
                    backgroundColor: theme.accent,
                  }}
                  className="h-full rounded-full transition-all duration-200"
                />
              </div>
              <span className="hidden shrink-0 tabular-nums sm:inline">
                {overallProgressPercent}%
              </span>
            </div>

            <button
              type="button"
              disabled={!hasNextChapter}
              onClick={handleNextChapter}
              style={{
                borderColor: theme.border,
                backgroundColor: theme.bg,
                color: theme.text,
              }}
              className="inline-flex shrink-0 items-center gap-1 rounded-md border px-2.5 py-1 transition hover:opacity-85 disabled:cursor-not-allowed disabled:opacity-40"
            >
              <span>下一章</span>
              <ChevronRight className="h-3.5 w-3.5" />
            </button>
          </footer>
        </div>

        {/* Right-side character reference column */}
        {characterPanelOpen && (
          <>
            <div
              role="separator"
              aria-orientation="vertical"
              aria-label="調整右側人物欄寬度"
              onMouseDown={(e) => startResize('right', e)}
              title="拖曳調整人物對照欄寬度"
              className={`group relative z-10 w-1.5 shrink-0 cursor-col-resize transition-colors ${
                draggingSide === 'right' ? 'bg-amber-600/50' : 'hover:bg-amber-600/35'
              }`}
            />
            <aside
              aria-label="人物對照面板"
              style={{
                width: `${rightWidth}px`,
                backgroundColor: theme.surface,
                borderColor: theme.border,
                color: theme.text,
              }}
              className="flex h-full shrink-0 flex-col border-l"
            >
              {renderCharacterPanel ? (
                renderCharacterPanel({
                  bookId,
                  onClose: () => setCharacterPanelOpen(false),
                  onPopOut: handleOpenCharacterFloat,
                })
              ) : (
                <CharacterPanel
                  bookId={bookId}
                  layout="sidebar"
                  onClose={() => setCharacterPanelOpen(false)}
                />
              )}
            </aside>
          </>
        )}
      </div>

      <TypographyPopover
        open={typographyOpen}
        settings={settings}
        bookFormat={book?.format ?? 'txt'}
        encoding={book?.encoding ?? 'utf-8'}
        theme={theme}
        onUpdateSettings={onUpdateSettings}
        onChangeEncoding={handleChangeEncoding}
        onClose={() => setTypographyOpen(false)}
      />

      <ImageLightbox
        src={lightboxImage?.src ?? null}
        caption={lightboxImage?.caption}
        onClose={() => setLightboxImage(null)}
      />
    </div>
  );
}
