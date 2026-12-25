import { useEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  Edit3,
  FolderSearch,
  MoreHorizontal,
  Trash2,
} from 'lucide-react';
import { toAssetUrl } from '../../lib/tauri';
import type { Book } from '../../types/models';

interface CoverPalette {
  bg: string;
  accent: string;
  spine: string;
}

const COVER_PALETTES: CoverPalette[] = [
  { bg: 'from-[#6C343F] to-[#461E26]', accent: '#E8C9A0', spine: '#35151C' },
  { bg: 'from-[#2F5243] to-[#1D362B]', accent: '#D8DFC5', spine: '#13261E' },
  { bg: 'from-[#32465E] to-[#1E2C3E]', accent: '#D4DFEE', spine: '#15202E' },
  { bg: 'from-[#855A32] to-[#593A1E]', accent: '#F2DFC2', spine: '#422914' },
  { bg: 'from-[#4F3B30] to-[#32241C]', accent: '#E4CEB4', spine: '#221711' },
  { bg: 'from-[#2E555A] to-[#1B373B]', accent: '#CBE3E5', spine: '#122629' },
  { bg: 'from-[#563B59] to-[#37243A]', accent: '#E3D1E6', spine: '#271829' },
  { bg: 'from-[#7E4332] to-[#542A1E]', accent: '#F0D4C4', spine: '#3D1D14' },
];

function getPaletteForTitle(title: string): CoverPalette {
  let hash = 0;
  for (let i = 0; i < title.length; i += 1) {
    hash = (hash * 31 + title.charCodeAt(i)) | 0;
  }
  const index = Math.abs(hash) % COVER_PALETTES.length;
  return COVER_PALETTES[index] ?? COVER_PALETTES[0];
}

function getProgressStats(book: Book): {
  percent: number;
  label: string;
  started: boolean;
} {
  const started =
    book.lastReadAt !== null || book.currentChapter > 0 || book.progressRatio > 0;
  if (!started) {
    return { percent: 0, label: '尚未開始', started: false };
  }

  const total = Math.max(1, book.totalChapters);
  const clampedChapter = Math.min(total - 1, Math.max(0, book.currentChapter));
  const clampedRatio = Math.min(1, Math.max(0, book.progressRatio));
  const overall = Math.min(100, Math.round(((clampedChapter + clampedRatio) / total) * 100));

  return {
    percent: overall,
    label: `第 ${clampedChapter + 1} / ${total} 章 · ${overall}%`,
    started: true,
  };
}

export interface BookCardProps {
  book: Book;
  onOpen: (bookId: string) => void;
  onRelocate: (book: Book) => void;
  onEdit: (book: Book) => void;
  onDelete: (bookId: string) => void;
}

export function BookCard({
  book,
  onOpen,
  onRelocate,
  onEdit,
  onDelete,
}: BookCardProps) {
  const [menuOpen, setMenuOpen] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [imgError, setImgError] = useState(false);
  const menuRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    setImgError(false);
  }, [book.coverPath]);

  useEffect(() => {
    if (!menuOpen) {
      setConfirmDelete(false);
      return;
    }
    const handleOutside = (event: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(event.target as Node)) {
        setMenuOpen(false);
        setConfirmDelete(false);
      }
    };
    document.addEventListener('mousedown', handleOutside);
    return () => document.removeEventListener('mousedown', handleOutside);
  }, [menuOpen]);

  const coverUrl = !imgError ? toAssetUrl(book.coverPath) : null;
  const palette = getPaletteForTitle(book.title);
  const progress = getProgressStats(book);
  const formatBadge = book.format.toUpperCase();

  const handleCardActivate = () => {
    if (book.fileMissing) {
      onRelocate(book);
      return;
    }
    onOpen(book.id);
  };

  return (
    <article className="group relative flex flex-col">
      {/* Hardcover 3D book jacket container */}
      <div className="relative">
        <button
          type="button"
          onClick={handleCardActivate}
          aria-label={
            book.fileMissing
              ? `重新定位遺失書籍《${book.title}》`
              : `開啟《${book.title}》`
          }
          className="relative block w-full aspect-[2/3] rounded-r-xl rounded-l-[4px] text-left overflow-hidden cursor-pointer bg-[#EAE2D3] border-r-[3px] border-b-[2px] border-[#E4DAC7] shadow-[0_10px_24px_-10px_rgba(44,34,22,0.34),0_3px_8px_-2px_rgba(44,34,22,0.16)] transition-all duration-300 ease-out group-hover:-translate-y-1.5 group-hover:shadow-[0_18px_32px_-12px_rgba(44,34,22,0.44),0_6px_12px_-4px_rgba(44,34,22,0.2)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#9A6324] focus-visible:ring-offset-2 focus-visible:ring-offset-[#F7F3EC]"
        >
          {coverUrl ? (
            <img
              src={coverUrl}
              alt={book.title}
              onError={() => setImgError(true)}
              className={`w-full h-full object-cover transition-transform duration-500 group-hover:scale-[1.03] ${
                book.fileMissing ? 'opacity-65 grayscale-[35%]' : ''
              }`}
            />
          ) : (
            <div
              aria-hidden="true"
              className={`w-full h-full bg-gradient-to-br ${palette.bg} p-4 pl-6 flex flex-col justify-between relative ${
                book.fileMissing ? 'opacity-80' : ''
              }`}
            >
              {/* Decorative inner frame */}
              <div
                className="absolute inset-2.5 left-4 rounded-sm border pointer-events-none opacity-25"
                style={{ borderColor: palette.accent }}
              />

              <div className="flex items-start justify-between gap-2 relative z-10">
                <span
                  className="text-[10px] font-semibold tracking-widest px-1.5 py-0.5 rounded bg-black/25 backdrop-blur-xs"
                  style={{ color: palette.accent }}
                >
                  {formatBadge}
                </span>
              </div>

              <div className="my-auto relative z-10 pr-1">
                <p
                  className="font-serif text-[15px] font-semibold leading-snug line-clamp-3 drop-shadow-xs"
                  style={{ color: '#FFFBF4' }}
                >
                  {book.title}
                </p>
                {book.author && (
                  <p
                    className="mt-2 text-xs line-clamp-1 opacity-85"
                    style={{ color: palette.accent }}
                  >
                    {book.author}
                  </p>
                )}
              </div>

              <div className="relative z-10 flex items-center justify-between text-[10px] opacity-65 text-[#FFFBF4]">
                <span className="truncate">{book.folderGroup || '未分類'}</span>
              </div>
            </div>
          )}

          {/* Realistic hardcover left spine lighting & groove */}
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-y-0 left-0 w-4 bg-gradient-to-r from-black/38 via-white/18 to-transparent"
          />
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-y-0 left-[10px] w-[1px] bg-black/25"
          />
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-y-0 left-[11px] w-[1px] bg-white/25"
          />

          {/* Format badge when cover image is used */}
          {coverUrl && (
            <span className="pointer-events-none absolute top-2.5 left-4 px-1.5 py-0.5 rounded text-[10px] font-semibold tracking-wider bg-black/55 text-[#FFFBF4] backdrop-blur-xs">
              {formatBadge}
            </span>
          )}

          {/* Missing file badge overlay */}
          {book.fileMissing && (
            <div className="pointer-events-none absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/80 via-black/45 to-transparent pt-8 pb-2.5 px-3 flex items-center justify-between">
              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-semibold bg-amber-500/95 text-[#2C1806] shadow-sm">
                <AlertTriangle className="w-3 h-3" />
                檔案遺失
              </span>
            </div>
          )}
        </button>

        {/* Action Menu trigger (`...`) */}
        <div ref={menuRef} className="absolute top-2 right-2 z-20">
          <button
            type="button"
            aria-label={`更多操作：${book.title}`}
            aria-expanded={menuOpen}
            onClick={(e) => {
              e.stopPropagation();
              setMenuOpen((prev) => !prev);
            }}
            className={`w-7 h-7 rounded-full flex items-center justify-center bg-[#2C241E]/65 hover:bg-[#2C241E]/85 text-[#FFFBF4] backdrop-blur-xs transition-opacity cursor-pointer ${
              menuOpen ? 'opacity-100' : 'opacity-0 group-hover:opacity-100 focus-visible:opacity-100'
            }`}
          >
            <MoreHorizontal className="w-4 h-4" />
          </button>

          {menuOpen && (
            <div
              role="menu"
              className="absolute right-0 mt-1.5 w-44 rounded-xl bg-[#FFFDF9] border border-[#E2D9C8] shadow-xl py-1.5 text-xs text-[#3C332B] z-30"
            >
              <button
                type="button"
                role="menuitem"
                onClick={() => {
                  setMenuOpen(false);
                  onEdit(book);
                }}
                className="w-full px-3 py-2 flex items-center gap-2 hover:bg-[#F3ECE0] text-left cursor-pointer"
              >
                <Edit3 className="w-3.5 h-3.5 text-[#8B531B]" />
                <span>編輯書訊 / 封面</span>
              </button>

              <button
                type="button"
                role="menuitem"
                onClick={() => {
                  setMenuOpen(false);
                  onRelocate(book);
                }}
                className="w-full px-3 py-2 flex items-center gap-2 hover:bg-[#F3ECE0] text-left cursor-pointer"
              >
                <FolderSearch className="w-3.5 h-3.5 text-[#8B531B]" />
                <span>重新定位檔案</span>
              </button>

              <div className="my-1 border-t border-[#ECE4D6]" />

              {!confirmDelete ? (
                <button
                  type="button"
                  role="menuitem"
                  onClick={() => setConfirmDelete(true)}
                  className="w-full px-3 py-2 flex items-center gap-2 hover:bg-red-50 text-red-700 text-left cursor-pointer"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  <span>移出書架</span>
                </button>
              ) : (
                <div className="px-3 py-2 space-y-2 bg-red-50/70">
                  <p className="text-[11px] font-medium text-red-800">
                    確定移出書架？（不會刪除原檔）
                  </p>
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => {
                        setMenuOpen(false);
                        setConfirmDelete(false);
                        onDelete(book.id);
                      }}
                      className="flex-1 px-2 py-1 rounded-md bg-red-600 hover:bg-red-700 text-white font-medium cursor-pointer"
                    >
                      確認移出
                    </button>
                    <button
                      type="button"
                      onClick={() => setConfirmDelete(false)}
                      className="px-2 py-1 rounded-md bg-white border border-[#DDD3C3] hover:bg-[#F5EFE4] text-[#554B41] cursor-pointer"
                    >
                      取消
                    </button>
                  </div>
                </div>
              )}
            </div>
          )}
        </div>
      </div>

      {/* Book Metadata & Progress */}
      <div className="mt-2.5 px-0.5 space-y-1.5">
        <div>
          <h3
            title={book.title}
            className="text-[13px] font-semibold text-[#2C241E] leading-snug line-clamp-2"
          >
            {book.title}
          </h3>
          <p className="text-[11px] text-[#7D7164] truncate mt-0.5">
            {book.author || '未知作者'}
          </p>
        </div>

        {/* Reading Progress Bar */}
        <div className="space-y-1">
          <div className="h-1.5 w-full rounded-full bg-[#E6DDD0] overflow-hidden">
            <div
              className={`h-full rounded-full transition-all duration-300 ${
                book.fileMissing ? 'bg-amber-500' : 'bg-[#9A6324]'
              }`}
              style={{ width: `${progress.percent}%` }}
            />
          </div>
          <div className="flex items-center justify-between gap-2 text-[11px] text-[#7A6F63]">
            <span className="truncate">{progress.label}</span>
          </div>
        </div>

        {/* Direct relocate action for missing files */}
        {book.fileMissing && (
          <button
            type="button"
            onClick={() => onRelocate(book)}
            className="w-full mt-1 py-1.5 px-2.5 rounded-lg bg-amber-100 hover:bg-amber-200/90 text-amber-900 border border-amber-300/80 text-xs font-medium flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
          >
            <FolderSearch className="w-3.5 h-3.5" />
            重新定位
          </button>
        )}
      </div>
    </article>
  );
}
