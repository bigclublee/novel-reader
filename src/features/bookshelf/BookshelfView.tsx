import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowUpDown,
  BookPlus,
  FolderPlus,
  Search,
  Upload,
  X,
} from 'lucide-react';
import { filterBooks, getFolderGroups, sortBooks } from '../../lib/pagination';
import {
  api,
  pickBookFiles,
  pickBookFolder,
  pickSingleBookFile,
} from '../../lib/tauri';
import type { Book, BookSortBy } from '../../types/models';
import { BookCard } from './BookCard';
import { EditBookModal } from './EditBookModal';
import { FolderSidebar, type BookshelfFilterView } from './FolderSidebar';

export interface BookshelfViewProps {
  onOpenBook: (bookId: string) => void;
}

interface ToastState {
  kind: 'info' | 'error';
  message: string;
}

function isSupportedBookFile(filePath: string): boolean {
  return /\.(txt|epub)$/i.test(filePath.trim());
}

export function BookshelfView({ onOpenBook }: BookshelfViewProps) {
  const [books, setBooks] = useState<Book[]>([]);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [activeView, setActiveView] = useState<BookshelfFilterView>('all');
  const [activeFolder, setActiveFolder] = useState<string | null>(null);
  const [query, setQuery] = useState('');
  const [sortBy, setSortBy] = useState<BookSortBy>('lastRead');
  const [recursiveImport, setRecursiveImport] = useState(true);
  const [editingBook, setEditingBook] = useState<Book | null>(null);
  const [isDraggingOver, setIsDraggingOver] = useState(false);
  const [toast, setToast] = useState<ToastState | null>(null);
  const toastTimerRef = useRef<number | null>(null);
  const recursiveRef = useRef(recursiveImport);
  recursiveRef.current = recursiveImport;

  const showToast = useCallback((kind: 'info' | 'error', message: string) => {
    setToast({ kind, message });
    if (toastTimerRef.current !== null) {
      window.clearTimeout(toastTimerRef.current);
    }
    toastTimerRef.current = window.setTimeout(() => {
      setToast(null);
      toastTimerRef.current = null;
    }, 4500);
  }, []);

  useEffect(() => {
    return () => {
      if (toastTimerRef.current !== null) {
        window.clearTimeout(toastTimerRef.current);
      }
    };
  }, []);

  const refreshBooks = useCallback(async () => {
    try {
      const list = await api.listBooks();
      setBooks(list);
    } catch (err) {
      showToast('error', err instanceof Error ? err.message : '無法載入書架清單');
    } finally {
      setLoading(false);
    }
  }, [showToast]);

  useEffect(() => {
    void refreshBooks();
  }, [refreshBooks]);

  const handleDroppedPaths = useCallback(
    async (paths: string[]) => {
      if (paths.length === 0) {
        return;
      }
      setBusy(true);
      try {
        const filePaths = paths.filter(isSupportedBookFile);
        const folderPaths = paths.filter((p) => !isSupportedBookFile(p));
        let importedCount = 0;

        if (filePaths.length > 0) {
          const imported = await api.importFiles(filePaths);
          importedCount += imported.length;
        }
        for (const folder of folderPaths) {
          const imported = await api.importFolder(folder, recursiveRef.current);
          importedCount += imported.length;
        }

        await refreshBooks();
        showToast(
          'info',
          importedCount > 0
            ? `已匯入 ${importedCount} 本書籍`
            : '未發現新的 TXT / EPUB 書籍',
        );
      } catch (err) {
        showToast('error', err instanceof Error ? err.message : '拖放匯入失敗');
      } finally {
        setBusy(false);
      }
    },
    [refreshBooks, showToast],
  );

  // Tauri native drag-and-drop listener (guarded for non-Tauri / jsdom environments)
  useEffect(() => {
    if (typeof window === 'undefined' || !('__TAURI_INTERNALS__' in window)) {
      return;
    }

    let cancelled = false;
    let unlisten: (() => void) | null = null;

    void import('@tauri-apps/api/window')
      .then(({ getCurrentWindow }) =>
        getCurrentWindow().onDragDropEvent((event) => {
          if (cancelled) {
            return;
          }
          const payload = event.payload;
          if (payload.type === 'enter' || payload.type === 'over') {
            setIsDraggingOver(true);
          } else if (payload.type === 'leave') {
            setIsDraggingOver(false);
          } else if (payload.type === 'drop') {
            setIsDraggingOver(false);
            void handleDroppedPaths(payload.paths);
          }
        }),
      )
      .then((fn) => {
        if (cancelled) {
          fn();
        } else {
          unlisten = fn;
        }
      })
      .catch(() => {
        // Ignore when Tauri window API is unavailable
      });

    return () => {
      cancelled = true;
      if (unlisten) {
        unlisten();
      }
    };
  }, [handleDroppedPaths]);

  const handleImportFiles = async () => {
    setBusy(true);
    try {
      const paths = await pickBookFiles();
      if (paths.length === 0) {
        return;
      }
      const imported = await api.importFiles(paths);
      await refreshBooks();
      showToast('info', `已匯入 ${imported.length} 本書籍`);
    } catch (err) {
      showToast('error', err instanceof Error ? err.message : '匯入書籍檔案失敗');
    } finally {
      setBusy(false);
    }
  };

  const handleImportFolder = async () => {
    setBusy(true);
    try {
      const folder = await pickBookFolder();
      if (!folder) {
        return;
      }
      const imported = await api.importFolder(folder, recursiveImport);
      await refreshBooks();
      showToast(
        'info',
        imported.length > 0
          ? `已從資料夾匯入 ${imported.length} 本書籍`
          : '資料夾內沒有新的 TXT / EPUB 書籍',
      );
    } catch (err) {
      showToast('error', err instanceof Error ? err.message : '匯入資料夾失敗');
    } finally {
      setBusy(false);
    }
  };

  const handleRelocateBook = async (book: Book) => {
    try {
      const newPath = await pickSingleBookFile();
      if (!newPath) {
        return;
      }
      await api.relocateBook(book.id, newPath);
      await refreshBooks();
      showToast('info', `已重新定位《${book.title}》`);
    } catch (err) {
      showToast('error', err instanceof Error ? err.message : '重新定位檔案失敗');
    }
  };

  const handleDeleteBook = async (bookId: string) => {
    try {
      await api.deleteBook(bookId);
      await refreshBooks();
      showToast('info', '已將書籍移出書架');
    } catch (err) {
      showToast('error', err instanceof Error ? err.message : '移出書架失敗');
    }
  };

  const handleSelectView = (view: BookshelfFilterView, folderGroup?: string) => {
    setActiveView(view);
    setActiveFolder(view === 'folder' ? (folderGroup ?? null) : null);
  };

  const folderGroups = useMemo(() => getFolderGroups(books), [books]);
  const recentCount = useMemo(
    () => books.filter((book) => book.lastReadAt !== null).length,
    [books],
  );

  const visibleBooks = useMemo(() => {
    const filtered = filterBooks(books, {
      view: activeView,
      folderGroup: activeFolder ?? undefined,
      query,
    });
    return sortBooks(filtered, sortBy);
  }, [books, activeView, activeFolder, query, sortBy]);

  const currentHeading =
    activeView === 'all'
      ? '全部書籍'
      : activeView === 'recent'
        ? '最近閱讀'
        : activeFolder ?? '資料夾';

  return (
    <div className="relative flex h-screen w-full overflow-hidden bg-[#F7F3EC] text-[#2C241E]">
      <FolderSidebar
        activeView={activeView}
        activeFolder={activeFolder}
        totalCount={books.length}
        recentCount={recentCount}
        folderGroups={folderGroups}
        onSelectView={handleSelectView}
      />

      <div className="flex-1 flex flex-col min-w-0">
        {/* Top Header */}
        <header className="shrink-0 border-b border-[#E5DDD0] bg-[#FAF7F1]/85 backdrop-blur-md px-6 py-4 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-baseline gap-2.5">
              <h1 className="text-xl font-semibold tracking-tight text-[#2C241E]">
                {currentHeading}
              </h1>
              <span className="text-xs font-medium text-[#85786A] bg-[#EFE8DC] px-2.5 py-0.5 rounded-full">
                共 {visibleBooks.length} 本
              </span>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                disabled={busy}
                onClick={handleImportFiles}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[#9A6324] hover:bg-[#84531D] disabled:opacity-60 text-[#FFFBF5] text-xs font-medium shadow-xs transition-colors cursor-pointer"
              >
                <BookPlus className="w-3.5 h-3.5" />
                選取書籍檔案
              </button>

              <div className="inline-flex items-center rounded-xl bg-[#FFFDF8] border border-[#DDD3C3] p-0.5 shadow-2xs">
                <button
                  type="button"
                  disabled={busy}
                  onClick={handleImportFolder}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg hover:bg-[#F3ECE0] disabled:opacity-60 text-[#4A3F35] text-xs font-medium transition-colors cursor-pointer"
                >
                  <FolderPlus className="w-3.5 h-3.5 text-[#9A6324]" />
                  選取資料夾
                </button>
                <label className="inline-flex items-center gap-1.5 px-2.5 py-1.5 border-l border-[#EAE2D3] text-[11px] text-[#6F6458] cursor-pointer select-none">
                  <input
                    type="checkbox"
                    checked={recursiveImport}
                    onChange={(e) => setRecursiveImport(e.target.checked)}
                    className="rounded accent-[#9A6324] cursor-pointer"
                  />
                  含子資料夾
                </label>
              </div>
            </div>
          </div>

          {/* Search & Sort Bar */}
          <div className="flex flex-wrap items-center gap-3">
            <div className="relative flex-1 min-w-[220px] max-w-md">
              <Search className="w-4 h-4 text-[#978A7C] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="search"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="搜尋書名或作者…"
                className="w-full pl-9 pr-8 py-2 rounded-xl bg-[#FFFDF8] border border-[#DDD3C3] text-sm text-[#2C241E] placeholder:text-[#A39686] focus:outline-none focus:ring-2 focus:ring-[#9A6324]/35 focus:border-[#9A6324]"
              />
              {query && (
                <button
                  type="button"
                  aria-label="清除搜尋"
                  onClick={() => setQuery('')}
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 text-[#978A7C] hover:text-[#2C241E] cursor-pointer"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              )}
            </div>

            <div className="flex items-center gap-1.5 text-xs text-[#6F6458]">
              <ArrowUpDown className="w-3.5 h-3.5 text-[#9A7B56]" />
              <select
                aria-label="排序方式"
                value={sortBy}
                onChange={(e) => setSortBy(e.target.value as BookSortBy)}
                className="px-3 py-2 rounded-xl bg-[#FFFDF8] border border-[#DDD3C3] text-xs font-medium text-[#3F362E] focus:outline-none focus:ring-2 focus:ring-[#9A6324]/35 cursor-pointer"
              >
                <option value="lastRead">最近閱讀</option>
                <option value="title">書名</option>
                <option value="addedAt">加入時間</option>
              </select>
            </div>
          </div>
        </header>

        {/* Status / Error Toast Banner */}
        {toast && (
          <div
            role="status"
            className={`mx-6 mt-4 px-4 py-2.5 rounded-xl border text-xs font-medium flex items-center justify-between shadow-xs ${
              toast.kind === 'error'
                ? 'bg-red-50 border-red-200 text-red-800'
                : 'bg-[#FFFDF8] border-[#DFD2BC] text-[#5B4124]'
            }`}
          >
            <span>{toast.message}</span>
            <button
              type="button"
              aria-label="關閉提示"
              onClick={() => setToast(null)}
              className="p-0.5 rounded hover:bg-black/5 cursor-pointer"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        )}

        {/* Bookshelf Grid */}
        <main className="flex-1 overflow-y-auto px-6 py-6">
          {loading ? (
            <div className="h-full flex items-center justify-center text-sm text-[#85786A]">
              正在整理書架…
            </div>
          ) : books.length === 0 ? (
            <div className="h-full flex flex-col items-center justify-center text-center max-w-md mx-auto space-y-4">
              <div className="w-16 h-16 rounded-2xl bg-[#EFE8DC] border border-[#E2D8C7] flex items-center justify-center text-[#9A6324]">
                <BookPlus className="w-7 h-7" />
              </div>
              <div className="space-y-1.5">
                <h2 className="text-lg font-semibold text-[#2C241E]">書架還空著呢</h2>
                <p className="text-sm text-[#7D7164] leading-relaxed">
                  點擊上方「選取書籍檔案」或「選取資料夾」，或直接將本機 TXT / EPUB
                  拖曳至此，原檔保留於原路徑不佔重複空間。
                </p>
              </div>
              <div className="flex items-center gap-2.5 pt-1">
                <button
                  type="button"
                  onClick={handleImportFiles}
                  className="px-4 py-2 rounded-xl bg-[#9A6324] hover:bg-[#84531D] text-[#FFFBF5] text-xs font-medium shadow-xs cursor-pointer"
                >
                  選取書籍檔案
                </button>
                <button
                  type="button"
                  onClick={handleImportFolder}
                  className="px-4 py-2 rounded-xl bg-[#FFFDF8] border border-[#DDD3C3] hover:bg-[#F3ECE0] text-[#4A3F35] text-xs font-medium cursor-pointer"
                >
                  選取資料夾
                </button>
              </div>
            </div>
          ) : visibleBooks.length === 0 ? (
            <div className="h-full flex flex-col items-center justify-center text-center space-y-3">
              <p className="text-sm text-[#7D7164]">找不到符合條件的書籍</p>
              <button
                type="button"
                onClick={() => {
                  setQuery('');
                  handleSelectView('all');
                }}
                className="px-3.5 py-1.5 rounded-xl bg-[#FFFDF8] border border-[#DDD3C3] hover:bg-[#F3ECE0] text-xs font-medium text-[#5A4F44] cursor-pointer"
              >
                顯示全部書籍
              </button>
            </div>
          ) : (
            <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 xl:grid-cols-6 gap-x-6 gap-y-8">
              {visibleBooks.map((book) => (
                <BookCard
                  key={book.id}
                  book={book}
                  onOpen={onOpenBook}
                  onRelocate={handleRelocateBook}
                  onEdit={setEditingBook}
                  onDelete={handleDeleteBook}
                />
              ))}
            </div>
          )}
        </main>
      </div>

      {/* Drag & Drop Overlay */}
      {isDraggingOver && (
        <div className="fixed inset-0 z-40 bg-[#2C241E]/35 backdrop-blur-xs flex items-center justify-center p-8 pointer-events-none">
          <div className="rounded-2xl bg-[#FAF6EE]/95 border-2 border-dashed border-[#9A6324] px-10 py-8 text-center shadow-2xl space-y-2">
            <Upload className="w-8 h-8 text-[#9A6324] mx-auto" />
            <p className="text-base font-semibold text-[#2C241E]">
              放開以匯入小說檔案或資料夾
            </p>
            <p className="text-xs text-[#7D7164]">
              支援 TXT / EPUB，以原地關聯方式加入書架
            </p>
          </div>
        </div>
      )}

      {/* Edit Book Metadata Modal */}
      <EditBookModal
        book={editingBook}
        existingFolders={folderGroups.map((g) => g.name)}
        onClose={() => setEditingBook(null)}
        onSaved={() => {
          void refreshBooks();
          showToast('info', '已更新書籍資訊');
        }}
      />
    </div>
  );
}

export default BookshelfView;
