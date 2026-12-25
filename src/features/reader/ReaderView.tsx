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

  const [tocOpen, setTocOpen] = useState<boolean>(false);
  const [typographyOpen, setTypographyOpen] = useState<boolean>(false);
  const [characterPanelOpen, setCharacterPanelOpen] = useState<boolean>(false);
  const [lightboxImage, setLightboxImage] = useState<{
    src: string;
    caption?: string;
  } | null>(null);

  const saveTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const currentChapterRef = useRef<number>(0);
  const suppressSaveRef = useRef<boolean>(false);

  currentChapterRef.current = currentChapter;

  const clearPendingSave = useCallback(() => {
    if (saveTimerRef.current !== null) {
      clearTimeout(saveTimerRef.current);
      saveTimerRef.current = null;
    }
  }, []);

  const scheduleProgressSave = useCallback(
    (chapterIndex: number, ratio: number) => {
      if (suppressSaveRef.current) {
        return;
      }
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
      if (opts?.skipSave) {
        suppressSaveRef.current = true;
      }
      setChapter(content);
      setCurrentChapter(content.index);
      setProgressRatio(ratio);
      setInitialRatio(ratio);
      setLandOnLastPage(Boolean(opts?.landOnLast));
      setJumpToken((prev) => prev + 1);
      if (opts?.skipSave) {
        // Release suppression after React flushes synchronous scroll/page effects
        queueMicrotask(() => {
          suppressSaveRef.current = false;
        });
      } else {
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
          suppressSaveRef.current = true;
          setProgressRatio(payload.progressRatio);
          setInitialRatio(payload.progressRatio);
          setLandOnLastPage(false);
          setJumpToken((prev) => prev + 1);
          queueMicrotask(() => {
            suppressSaveRef.current = false;
          });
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

  const handleOpenMiniReader = useCallback(() => {
    void api.openMiniReader(false);
  }, []);

  const handleOpenCharacterFloat = useCallback(() => {
    void api.openCharacterFloat();
  }, []);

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

  return (
    <div
      style={{ backgroundColor: theme.bg, color: theme.text }}
      className="flex h-screen flex-col overflow-hidden"
    >
      <ReaderToolbar
        bookTitle={book?.title ?? '載入中...'}
        chapterTitle={chapter?.title ?? ''}
        theme={theme}
        tocOpen={tocOpen}
        typographyOpen={typographyOpen}
        characterPanelOpen={characterPanelOpen}
        onBackToShelf={onBackToShelf}
        onToggleToc={() => {
          setTocOpen((prev) => !prev);
          setTypographyOpen(false);
        }}
        onToggleTypography={() => {
          setTypographyOpen((prev) => !prev);
          setTocOpen(false);
        }}
        onToggleCharacterPanel={() => setCharacterPanelOpen((prev) => !prev)}
        onOpenMiniReader={handleOpenMiniReader}
        onOpenCharacterFloat={handleOpenCharacterFloat}
      />

      <div className="relative flex min-h-0 flex-1 overflow-hidden">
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

        {/* Right-side character reference drawer slot */}
        {characterPanelOpen && (
          <aside
            aria-label="人物對照面板"
            style={{
              backgroundColor: theme.surface,
              borderColor: theme.border,
              color: theme.text,
            }}
            className="flex h-full w-80 shrink-0 flex-col border-l"
          >
            {renderCharacterPanel ? (
              renderCharacterPanel({
                bookId,
                onClose: () => setCharacterPanelOpen(false),
                onPopOut: handleOpenCharacterFloat,
              })
            ) : (
              <div className="flex flex-1 flex-col items-center justify-center p-6 text-center">
                <p style={{ color: theme.mutedText }} className="text-xs">
                  人物對照面板尚未掛載
                </p>
              </div>
            )}
          </aside>
        )}
      </div>

      {/* Bottom Status Bar */}
      <footer
        style={{
          backgroundColor: theme.surface,
          color: theme.mutedText,
          borderColor: theme.border,
        }}
        className="flex h-9 shrink-0 items-center justify-between border-t px-4 text-xs"
      >
        <div className="flex items-center gap-3">
          <span>
            第 {currentChapter + 1} / {totalChapters} 章
          </span>
          {isPaginated && (
            <span>
              第 {pageMetrics.currentPage + 1} / {pageMetrics.totalPages} 頁
            </span>
          )}
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            disabled={!hasPrevChapter}
            onClick={() => handlePrevChapter(false)}
            style={{ color: theme.text }}
            className="inline-flex items-center gap-1 rounded px-2 py-1 transition hover:opacity-80 disabled:cursor-not-allowed disabled:opacity-40"
          >
            <ChevronLeft className="h-3.5 w-3.5" />
            <span>上一章</span>
          </button>
          <button
            type="button"
            disabled={!hasNextChapter}
            onClick={handleNextChapter}
            style={{ color: theme.text }}
            className="inline-flex items-center gap-1 rounded px-2 py-1 transition hover:opacity-80 disabled:cursor-not-allowed disabled:opacity-40"
          >
            <span>下一章</span>
            <ChevronRight className="h-3.5 w-3.5" />
          </button>
        </div>
      </footer>

      <TocBookmarkDrawer
        open={tocOpen}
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
