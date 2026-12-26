import {
  ArrowLeft,
  BookOpen,
  PictureInPicture2,
  SlidersHorizontal,
  Users,
} from 'lucide-react';
import type { ThemeDefinition } from '../../lib/themes';
import type { ChapterSummary } from '../../types/models';

export interface ReaderToolbarProps {
  bookTitle: string;
  chapterTitle: string;
  chapters: ChapterSummary[];
  currentChapter: number;
  fontSize: number;
  theme: ThemeDefinition;
  tocOpen: boolean;
  typographyOpen: boolean;
  characterPanelOpen: boolean;
  onBackToShelf: () => void;
  onSelectChapter: (chapterIndex: number) => void;
  onAdjustFontSize: (delta: number) => void;
  onToggleToc: () => void;
  onToggleTypography: () => void;
  onToggleCharacterPanel: () => void;
  onOpenMiniReader: () => void;
}

export function ReaderToolbar({
  bookTitle,
  chapterTitle,
  chapters,
  currentChapter,
  fontSize,
  theme,
  tocOpen,
  typographyOpen,
  characterPanelOpen,
  onBackToShelf,
  onSelectChapter,
  onAdjustFontSize,
  onToggleToc,
  onToggleTypography,
  onToggleCharacterPanel,
  onOpenMiniReader,
}: ReaderToolbarProps) {
  const buttonStyle = (active = false): React.CSSProperties =>
    active
      ? {
          backgroundColor: theme.accent,
          color: '#FFFFFF',
          borderColor: theme.accent,
        }
      : {
          backgroundColor: theme.bg,
          color: theme.text,
          borderColor: theme.border,
        };

  return (
    <header
      style={{
        backgroundColor: theme.surface,
        color: theme.text,
        borderColor: theme.border,
      }}
      className="z-20 flex h-12 shrink-0 items-center justify-between gap-2 border-b px-3"
    >
      {/* Left: Back + Title + Quick Chapter Select */}
      <div className="flex min-w-0 flex-1 items-center gap-2">
        <button
          type="button"
          onClick={onBackToShelf}
          style={buttonStyle(false)}
          className="inline-flex shrink-0 items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-xs font-medium transition hover:opacity-90"
        >
          <ArrowLeft className="h-3.5 w-3.5" />
          <span>返回書架</span>
        </button>

        <div className="min-w-0 shrink">
          <div className="truncate text-sm font-semibold leading-tight">
            {bookTitle}
          </div>
          {chapterTitle && (
            <div
              style={{ color: theme.mutedText }}
              className="truncate text-[11px] leading-tight"
            >
              {chapterTitle}
            </div>
          )}
        </div>

        {chapters.length > 0 && (
          <select
            aria-label="快速切換章節"
            value={currentChapter}
            onChange={(e) => onSelectChapter(Number(e.target.value))}
            style={{
              backgroundColor: theme.bg,
              color: theme.text,
              borderColor: theme.border,
            }}
            className="hidden max-w-[220px] truncate rounded-lg border px-2 py-1 text-xs xl:block"
          >
            {chapters.map((ch) => (
              <option key={ch.index} value={ch.index}>
                {ch.index + 1}. {ch.title}
              </option>
            ))}
          </select>
        )}
      </div>

      {/* Right: Reader controls */}
      <div className="flex shrink-0 items-center gap-1.5">
        <button
          type="button"
          aria-pressed={tocOpen}
          onClick={onToggleToc}
          style={buttonStyle(tocOpen)}
          className="inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-xs font-medium transition hover:opacity-90"
        >
          <BookOpen className="h-3.5 w-3.5" />
          <span>作品章節</span>
        </button>

        <div
          style={{ borderColor: theme.border, backgroundColor: theme.bg }}
          className="hidden items-center overflow-hidden rounded-lg border md:flex"
        >
          <button
            type="button"
            disabled={fontSize <= 12}
            onClick={() => onAdjustFontSize(-1)}
            aria-label="縮小字體"
            title="縮小字體"
            className="px-2 py-1.5 text-xs font-medium transition hover:bg-current/10 disabled:opacity-35"
          >
            A-
          </button>
          <button
            type="button"
            disabled={fontSize >= 36}
            onClick={() => onAdjustFontSize(1)}
            aria-label="放大字體"
            title="放大字體"
            style={{ borderColor: theme.border }}
            className="border-l px-2 py-1.5 text-xs font-medium transition hover:bg-current/10 disabled:opacity-35"
          >
            A+
          </button>
        </div>

        <button
          type="button"
          aria-pressed={typographyOpen}
          onClick={onToggleTypography}
          style={buttonStyle(typographyOpen)}
          className="inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-xs font-medium transition hover:opacity-90"
        >
          <SlidersHorizontal className="h-3.5 w-3.5" />
          <span>排版主題</span>
        </button>

        <button
          type="button"
          aria-pressed={characterPanelOpen}
          onClick={onToggleCharacterPanel}
          style={buttonStyle(characterPanelOpen)}
          className="inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-xs font-medium transition hover:opacity-90"
        >
          <Users className="h-3.5 w-3.5" />
          <span>人物對照 (C)</span>
        </button>

        <button
          type="button"
          onClick={onOpenMiniReader}
          style={buttonStyle(false)}
          title="開啟迷你懸浮閱讀窗"
          className="inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-xs font-medium transition hover:opacity-90"
        >
          <PictureInPicture2 className="h-3.5 w-3.5" />
          <span>迷你懸浮窗</span>
        </button>
      </div>
    </header>
  );
}
