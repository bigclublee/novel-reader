import { useEffect, useMemo, useRef, useState } from 'react';
import {
  Bookmark as BookmarkIcon,
  List,
  Plus,
  Search,
  Trash2,
  X,
} from 'lucide-react';
import type { ThemeDefinition } from '../../lib/themes';
import type { Bookmark, ChapterSummary } from '../../types/models';

export interface TocBookmarkDrawerProps {
  open: boolean;
  width?: number;
  theme: ThemeDefinition;
  chapters: ChapterSummary[];
  currentChapter: number;
  bookmarks: Bookmark[];
  currentProgressRatio: number;
  onSelectChapter: (chapterIndex: number) => void;
  onAddBookmark: (note: string) => Promise<void> | void;
  onJumpBookmark: (bookmark: Bookmark) => void;
  onDeleteBookmark: (bookmarkId: string) => Promise<void> | void;
  onClose: () => void;
}

export function TocBookmarkDrawer({
  open,
  width = 240,
  theme,
  chapters,
  currentChapter,
  bookmarks,
  currentProgressRatio,
  onSelectChapter,
  onAddBookmark,
  onJumpBookmark,
  onDeleteBookmark,
  onClose,
}: TocBookmarkDrawerProps) {
  const [activeTab, setActiveTab] = useState<'toc' | 'bookmarks'>('toc');
  const [chapterQuery, setChapterQuery] = useState('');
  const [note, setNote] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const activeChapterRef = useRef<HTMLButtonElement | null>(null);

  useEffect(() => {
    if (open && activeTab === 'toc' && !chapterQuery.trim()) {
      activeChapterRef.current?.scrollIntoView?.({ block: 'nearest' });
    }
  }, [open, activeTab, currentChapter, chapterQuery]);

  const filteredChapters = useMemo(() => {
    const q = chapterQuery.trim().toLowerCase();
    if (!q) {
      return chapters;
    }
    return chapters.filter(
      (ch) =>
        ch.title.toLowerCase().includes(q) ||
        String(ch.index + 1).includes(q),
    );
  }, [chapters, chapterQuery]);

  if (!open) {
    return null;
  }

  const handleSubmitBookmark = async (event: React.FormEvent) => {
    event.preventDefault();
    if (submitting) {
      return;
    }
    setSubmitting(true);
    try {
      await onAddBookmark(note.trim());
      setNote('');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <aside
      aria-label="作品章節與書籤"
      style={{
        width: `${width}px`,
        backgroundColor: theme.surface,
        color: theme.text,
        borderColor: theme.border,
      }}
      className="flex h-full shrink-0 flex-col border-r"
    >
      {/* Top Tabs + Collapse Button */}
      <div
        style={{ borderColor: theme.border }}
        className="flex shrink-0 items-center justify-between gap-1 border-b px-3 py-2.5"
      >
        <div role="tablist" className="flex items-center gap-1">
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'toc'}
            onClick={() => setActiveTab('toc')}
            style={
              activeTab === 'toc'
                ? { backgroundColor: theme.accent, color: '#FFFFFF' }
                : { color: theme.mutedText }
            }
            className="inline-flex items-center gap-1.5 rounded-md px-2.5 py-1 text-xs font-medium transition"
          >
            <List className="h-3.5 w-3.5" />
            <span>作品章節</span>
            <span className="text-[10px] opacity-80">{chapters.length}</span>
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'bookmarks'}
            onClick={() => setActiveTab('bookmarks')}
            style={
              activeTab === 'bookmarks'
                ? { backgroundColor: theme.accent, color: '#FFFFFF' }
                : { color: theme.mutedText }
            }
            className="inline-flex items-center gap-1.5 rounded-md px-2.5 py-1 text-xs font-medium transition"
          >
            <BookmarkIcon className="h-3.5 w-3.5" />
            <span>我的書籤</span>
            {bookmarks.length > 0 && (
              <span className="text-[10px] opacity-80">{bookmarks.length}</span>
            )}
          </button>
        </div>
        <button
          type="button"
          onClick={onClose}
          aria-label="收合章節側欄"
          title="收合章節側欄"
          style={{ color: theme.mutedText }}
          className="rounded p-1 transition hover:opacity-80"
        >
          <X className="h-4 w-4" />
        </button>
      </div>

      {activeTab === 'toc' ? (
        <div className="flex min-h-0 flex-1 flex-col">
          {/* Chapter Search */}
          <div
            style={{ borderColor: theme.border }}
            className="shrink-0 border-b px-3 py-2"
          >
            <div className="relative">
              <Search className="pointer-events-none absolute top-1/2 left-2.5 h-3.5 w-3.5 -translate-y-1/2 opacity-45" />
              <input
                type="text"
                value={chapterQuery}
                onChange={(e) => setChapterQuery(e.target.value)}
                placeholder="搜尋章節名稱或編號..."
                style={{
                  backgroundColor: theme.bg,
                  color: theme.text,
                  borderColor: theme.border,
                }}
                className="w-full rounded-lg border py-1.5 pr-7 pl-8 text-xs outline-none"
              />
              {chapterQuery && (
                <button
                  type="button"
                  onClick={() => setChapterQuery('')}
                  aria-label="清除章節搜尋"
                  className="absolute top-1/2 right-2 -translate-y-1/2 opacity-55 hover:opacity-100"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              )}
            </div>
          </div>

          {/* Chapter List */}
          <div className="min-h-0 flex-1 overflow-y-auto p-2">
            {filteredChapters.length === 0 ? (
              <p
                style={{ color: theme.mutedText }}
                className="px-3 py-6 text-center text-xs"
              >
                {chapters.length === 0 ? '尚無章節資料' : '找不到符合的章節'}
              </p>
            ) : (
              <ul className="space-y-1">
                {filteredChapters.map((chapter) => {
                  const isActive = chapter.index === currentChapter;
                  return (
                    <li key={chapter.index}>
                      <button
                        ref={isActive ? activeChapterRef : undefined}
                        type="button"
                        aria-current={isActive ? 'true' : undefined}
                        onClick={() => onSelectChapter(chapter.index)}
                        style={
                          isActive
                            ? {
                                backgroundColor: theme.bg,
                                color: theme.accent,
                                borderColor: theme.accent,
                              }
                            : {
                                color: theme.text,
                                borderColor: 'transparent',
                              }
                        }
                        className={`flex w-full items-start gap-2 rounded-lg border px-2.5 py-2 text-left text-xs leading-relaxed transition hover:opacity-90 ${
                          isActive ? 'font-semibold shadow-2xs' : ''
                        }`}
                      >
                        <span
                          style={{ color: theme.mutedText }}
                          className="mt-0.5 shrink-0 font-mono text-[11px] tabular-nums opacity-75"
                        >
                          {String(chapter.index + 1).padStart(2, '0')}
                        </span>
                        <span className="line-clamp-2 min-w-0 flex-1 break-words">
                          {chapter.title}
                        </span>
                      </button>
                    </li>
                  );
                })}
              </ul>
            )}
          </div>
        </div>
      ) : (
        <div className="flex min-h-0 flex-1 flex-col overflow-hidden">
          <form
            onSubmit={handleSubmitBookmark}
            style={{ borderColor: theme.border }}
            className="shrink-0 border-b p-3"
          >
            <div
              style={{ color: theme.mutedText }}
              className="mb-2 flex items-center justify-between text-xs"
            >
              <span>目前位置：第 {currentChapter + 1} 章</span>
              <span>{Math.round(currentProgressRatio * 100)}%</span>
            </div>
            <div className="flex gap-1.5">
              <input
                type="text"
                value={note}
                onChange={(e) => setNote(e.target.value)}
                placeholder="輸入書籤備註（選填）"
                style={{
                  backgroundColor: theme.bg,
                  color: theme.text,
                  borderColor: theme.border,
                }}
                className="min-w-0 flex-1 rounded-lg border px-2.5 py-1.5 text-xs"
              />
              <button
                type="submit"
                disabled={submitting}
                style={{ backgroundColor: theme.accent, color: '#FFFFFF' }}
                className="inline-flex shrink-0 items-center gap-1 rounded-lg px-2.5 py-1.5 text-xs font-medium transition hover:opacity-90 disabled:opacity-50"
              >
                <Plus className="h-3.5 w-3.5" />
                <span>新增書籤</span>
              </button>
            </div>
          </form>

          <div className="min-h-0 flex-1 overflow-y-auto p-2">
            {bookmarks.length === 0 ? (
              <p
                style={{ color: theme.mutedText }}
                className="px-3 py-8 text-center text-xs"
              >
                尚未建立任何書籤
              </p>
            ) : (
              <ul className="space-y-2">
                {bookmarks.map((bm) => (
                  <li
                    key={bm.id}
                    style={{
                      backgroundColor: theme.bg,
                      borderColor: theme.border,
                    }}
                    className="rounded-lg border p-2.5"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <button
                        type="button"
                        onClick={() => onJumpBookmark(bm)}
                        className="min-w-0 flex-1 text-left"
                      >
                        <div className="truncate text-xs font-semibold">
                          {bm.chapterTitle || `第 ${bm.chapterIndex + 1} 章`}
                        </div>
                        {bm.note && (
                          <p
                            style={{ color: theme.mutedText }}
                            className="mt-1 line-clamp-2 text-xs"
                          >
                            {bm.note}
                          </p>
                        )}
                        <div
                          style={{ color: theme.mutedText }}
                          className="mt-1 text-[11px]"
                        >
                          進度 {Math.round(bm.progressRatio * 100)}%
                        </div>
                      </button>
                      <button
                        type="button"
                        onClick={() => onDeleteBookmark(bm.id)}
                        aria-label="刪除書籤"
                        style={{ color: theme.mutedText }}
                        className="rounded p-1 transition hover:text-red-500"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </div>
      )}
    </aside>
  );
}
