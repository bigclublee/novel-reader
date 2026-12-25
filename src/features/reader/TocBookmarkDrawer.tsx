import { useEffect, useRef, useState } from 'react';
import { Bookmark as BookmarkIcon, List, Plus, Trash2, X } from 'lucide-react';
import type { ThemeDefinition } from '../../lib/themes';
import type { Bookmark, ChapterSummary } from '../../types/models';

export interface TocBookmarkDrawerProps {
  open: boolean;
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
  const [note, setNote] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const activeChapterRef = useRef<HTMLButtonElement | null>(null);

  useEffect(() => {
    if (open && activeTab === 'toc') {
      activeChapterRef.current?.scrollIntoView?.({ block: 'center' });
    }
  }, [open, activeTab, currentChapter]);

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
    <div className="fixed inset-0 z-40 flex">
      <div
        className="fixed inset-0 bg-black/30"
        onClick={onClose}
        aria-hidden="true"
      />
      <aside
        role="dialog"
        aria-label="目錄與書籤"
        style={{
          backgroundColor: theme.surface,
          color: theme.text,
          borderColor: theme.border,
        }}
        className="relative z-10 flex h-full w-80 max-w-[85vw] flex-col border-r shadow-2xl"
      >
        <div
          style={{ borderColor: theme.border }}
          className="flex items-center justify-between border-b px-4 py-3"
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
              className="inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-medium transition"
            >
              <List className="h-3.5 w-3.5" />
              <span>章節目錄</span>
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
              className="inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-medium transition"
            >
              <BookmarkIcon className="h-3.5 w-3.5" />
              <span>我的書籤</span>
            </button>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="關閉目錄抽屜"
            style={{ color: theme.mutedText }}
            className="rounded p-1 transition hover:opacity-80"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {activeTab === 'toc' ? (
          <div className="flex-1 overflow-y-auto p-2">
            {chapters.length === 0 ? (
              <p
                style={{ color: theme.mutedText }}
                className="px-3 py-6 text-center text-xs"
              >
                尚無章節資料
              </p>
            ) : (
              <ul className="space-y-0.5">
                {chapters.map((chapter) => {
                  const isActive = chapter.index === currentChapter;
                  return (
                    <li key={chapter.index}>
                      <button
                        ref={isActive ? activeChapterRef : undefined}
                        type="button"
                        aria-current={isActive ? 'true' : undefined}
                        onClick={() => {
                          onSelectChapter(chapter.index);
                          onClose();
                        }}
                        style={
                          isActive
                            ? {
                                backgroundColor: theme.bg,
                                color: theme.accent,
                                borderColor: theme.accent,
                              }
                            : { color: theme.text }
                        }
                        className={`flex w-full items-center gap-2 rounded-lg px-3 py-2 text-left text-sm transition hover:opacity-90 ${
                          isActive ? 'border font-semibold' : ''
                        }`}
                      >
                        <span
                          style={{ color: theme.mutedText }}
                          className="w-7 shrink-0 text-xs tabular-nums"
                        >
                          {chapter.index + 1}.
                        </span>
                        <span className="truncate">{chapter.title}</span>
                      </button>
                    </li>
                  );
                })}
              </ul>
            )}
          </div>
        ) : (
          <div className="flex flex-1 flex-col overflow-hidden">
            <form
              onSubmit={handleSubmitBookmark}
              style={{ borderColor: theme.border }}
              className="border-b p-3"
            >
              <div
                style={{ color: theme.mutedText }}
                className="mb-2 flex items-center justify-between text-xs"
              >
                <span>目前位置：第 {currentChapter + 1} 章</span>
                <span>{Math.round(currentProgressRatio * 100)}%</span>
              </div>
              <div className="flex gap-2">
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
                  className="inline-flex shrink-0 items-center gap-1 rounded-lg px-3 py-1.5 text-xs font-medium transition hover:opacity-90 disabled:opacity-50"
                >
                  <Plus className="h-3.5 w-3.5" />
                  <span>新增書籤</span>
                </button>
              </div>
            </form>

            <div className="flex-1 overflow-y-auto p-2">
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
                          onClick={() => {
                            onJumpBookmark(bm);
                            onClose();
                          }}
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
    </div>
  );
}
