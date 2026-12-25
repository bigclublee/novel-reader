import { useEffect, useState, type FormEvent } from 'react';
import { Image as ImageIcon, X } from 'lucide-react';
import { api, pickImageFiles, toAssetUrl } from '../../lib/tauri';
import type { Book } from '../../types/models';

export interface EditBookModalProps {
  book: Book | null;
  existingFolders: string[];
  onClose: () => void;
  onSaved: (updated: Book) => void;
}

export function EditBookModal({
  book,
  existingFolders,
  onClose,
  onSaved,
}: EditBookModalProps) {
  const [title, setTitle] = useState('');
  const [author, setAuthor] = useState('');
  const [folderGroup, setFolderGroup] = useState('');
  const [coverImagePath, setCoverImagePath] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!book) {
      return;
    }
    setTitle(book.title);
    setAuthor(book.author);
    setFolderGroup(book.folderGroup);
    setCoverImagePath(null);
    setError(null);
  }, [book]);

  useEffect(() => {
    if (!book) {
      return;
    }
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [book, onClose]);

  if (!book) {
    return null;
  }

  const previewSource = coverImagePath ?? book.coverPath;
  const previewUrl = toAssetUrl(previewSource);

  const handlePickCover = async () => {
    try {
      const files = await pickImageFiles();
      if (files.length > 0 && files[0]) {
        setCoverImagePath(files[0]);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : '選取封面圖片失敗');
    }
  };

  const handleSubmit = async (event: FormEvent) => {
    event.preventDefault();
    const trimmedTitle = title.trim();
    if (!trimmedTitle) {
      setError('書名不可為空');
      return;
    }

    setSaving(true);
    setError(null);
    try {
      const updated = await api.updateBookMetadata({
        bookId: book.id,
        title: trimmedTitle,
        author: author.trim(),
        folderGroup: folderGroup.trim(),
        coverImagePath,
      });
      onSaved(updated);
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : '儲存書訊失敗');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="edit-book-modal-title"
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 backdrop-blur-xs p-4"
      onClick={(e) => {
        if (e.target === e.currentTarget) {
          onClose();
        }
      }}
    >
      <div className="w-full max-w-md rounded-2xl bg-[#FAF6EE] border border-[#DFD5C5] shadow-2xl overflow-hidden text-[#2C241E]">
        <div className="px-5 py-4 border-b border-[#E7DEC9] flex items-center justify-between">
          <h2 id="edit-book-modal-title" className="text-base font-semibold">
            編輯書訊與封面
          </h2>
          <button
            type="button"
            aria-label="關閉視窗"
            onClick={onClose}
            className="p-1 rounded-lg text-[#7D7164] hover:bg-[#EAE2D3] hover:text-[#2C241E] cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-5 space-y-4">
          {/* Cover picker */}
          <div className="flex items-center gap-4">
            <div className="w-20 h-28 rounded-r-lg rounded-l-[3px] overflow-hidden border border-[#DFD5C5] bg-[#EDE5D6] shrink-0 flex items-center justify-center shadow-sm">
              {previewUrl ? (
                <img
                  src={previewUrl}
                  alt={title || book.title}
                  className="w-full h-full object-cover"
                />
              ) : (
                <ImageIcon className="w-6 h-6 text-[#A39686]" />
              )}
            </div>
            <div className="flex-1 space-y-2">
              <p className="text-xs text-[#6F6458]">
                自訂精裝封面圖片（支援 PNG / JPG / WebP）
              </p>
              <button
                type="button"
                onClick={handlePickCover}
                className="px-3 py-1.5 rounded-lg bg-[#FFFDF8] border border-[#D8CCB8] hover:bg-[#F3ECE0] text-xs font-medium text-[#4A3F35] transition-colors cursor-pointer"
              >
                選擇封面圖片
              </button>
              {coverImagePath && (
                <p className="text-[11px] text-[#8B531B] truncate" title={coverImagePath}>
                  已選取新封面
                </p>
              )}
            </div>
          </div>

          <div className="space-y-3">
            <label className="block">
              <span className="block text-xs font-medium text-[#5A4F44] mb-1">書名</span>
              <input
                type="text"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                className="w-full px-3 py-2 rounded-xl bg-[#FFFDF8] border border-[#DDD3C3] text-sm focus:outline-none focus:ring-2 focus:ring-[#9A6324]/40 focus:border-[#9A6324]"
                required
              />
            </label>

            <label className="block">
              <span className="block text-xs font-medium text-[#5A4F44] mb-1">作者</span>
              <input
                type="text"
                value={author}
                onChange={(e) => setAuthor(e.target.value)}
                placeholder="輸入作者名稱"
                className="w-full px-3 py-2 rounded-xl bg-[#FFFDF8] border border-[#DDD3C3] text-sm focus:outline-none focus:ring-2 focus:ring-[#9A6324]/40 focus:border-[#9A6324]"
              />
            </label>

            <label className="block">
              <span className="block text-xs font-medium text-[#5A4F44] mb-1">
                資料夾分類
              </span>
              <input
                type="text"
                list="bookshelf-folder-suggestions"
                value={folderGroup}
                onChange={(e) => setFolderGroup(e.target.value)}
                placeholder="例如：輕小說、科幻、歷史"
                className="w-full px-3 py-2 rounded-xl bg-[#FFFDF8] border border-[#DDD3C3] text-sm focus:outline-none focus:ring-2 focus:ring-[#9A6324]/40 focus:border-[#9A6324]"
              />
              <datalist id="bookshelf-folder-suggestions">
                {existingFolders.map((folder) => (
                  <option key={folder} value={folder} />
                ))}
              </datalist>
            </label>
          </div>

          {error && (
            <p className="text-xs text-red-700 bg-red-50 border border-red-200 rounded-lg px-3 py-2">
              {error}
            </p>
          )}

          <div className="pt-2 flex items-center justify-end gap-2">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 rounded-xl text-xs font-medium text-[#5A4F44] hover:bg-[#EAE2D3] transition-colors cursor-pointer"
            >
              取消
            </button>
            <button
              type="submit"
              disabled={saving}
              className="px-4 py-2 rounded-xl text-xs font-medium bg-[#9A6324] hover:bg-[#84531D] disabled:opacity-50 text-[#FFFBF5] shadow-sm transition-colors cursor-pointer"
            >
              {saving ? '儲存中…' : '儲存變更'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
