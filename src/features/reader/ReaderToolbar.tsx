import {
  ArrowLeft,
  BookOpen,
  ExternalLink,
  PictureInPicture2,
  SlidersHorizontal,
  Users,
} from 'lucide-react';
import type { ThemeDefinition } from '../../lib/themes';

export interface ReaderToolbarProps {
  bookTitle: string;
  chapterTitle: string;
  theme: ThemeDefinition;
  tocOpen: boolean;
  typographyOpen: boolean;
  characterPanelOpen: boolean;
  onBackToShelf: () => void;
  onToggleToc: () => void;
  onToggleTypography: () => void;
  onToggleCharacterPanel: () => void;
  onOpenMiniReader: () => void;
  onOpenCharacterFloat: () => void;
}

export function ReaderToolbar({
  bookTitle,
  chapterTitle,
  theme,
  tocOpen,
  typographyOpen,
  characterPanelOpen,
  onBackToShelf,
  onToggleToc,
  onToggleTypography,
  onToggleCharacterPanel,
  onOpenMiniReader,
  onOpenCharacterFloat,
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
      className="z-20 flex h-12 shrink-0 items-center justify-between gap-3 border-b px-3"
    >
      {/* Left: Back + Title */}
      <div className="flex min-w-0 items-center gap-2.5">
        <button
          type="button"
          onClick={onBackToShelf}
          style={buttonStyle(false)}
          className="inline-flex shrink-0 items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-xs font-medium transition hover:opacity-90"
        >
          <ArrowLeft className="h-3.5 w-3.5" />
          <span>返回書架</span>
        </button>

        <div className="min-w-0">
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
          <span>目錄／書籤</span>
        </button>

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

        <button
          type="button"
          onClick={onOpenCharacterFloat}
          style={buttonStyle(false)}
          title="開啟獨立人物懸浮窗"
          className="inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-xs font-medium transition hover:opacity-90"
        >
          <ExternalLink className="h-3.5 w-3.5" />
          <span>人物懸浮窗</span>
        </button>
      </div>
    </header>
  );
}
