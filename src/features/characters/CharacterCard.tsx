import { Image as ImageIcon } from 'lucide-react';
import { getPrimaryImage } from '../../lib/pagination';
import { toAssetUrl } from '../../lib/tauri';
import type { CharacterWithImages } from '../../types/models';

export interface CharacterCardProps {
  character: CharacterWithImages;
  selected: boolean;
  onSelect: (characterId: string) => void;
}

const AVATAR_PALETTES = [
  'bg-amber-600/20 text-amber-800 dark:text-amber-200',
  'bg-emerald-600/20 text-emerald-800 dark:text-emerald-200',
  'bg-sky-600/20 text-sky-800 dark:text-sky-200',
  'bg-rose-600/20 text-rose-800 dark:text-rose-200',
  'bg-violet-600/20 text-violet-800 dark:text-violet-200',
  'bg-teal-600/20 text-teal-800 dark:text-teal-200',
];

function getInitial(name: string): string {
  const trimmed = name.trim();
  return trimmed.length > 0 ? Array.from(trimmed)[0] : '?';
}

function getPaletteClass(seed: string): string {
  let hash = 0;
  for (let i = 0; i < seed.length; i += 1) {
    hash = (hash * 31 + seed.charCodeAt(i)) | 0;
  }
  return AVATAR_PALETTES[Math.abs(hash) % AVATAR_PALETTES.length];
}

export function CharacterCard({ character, selected, onSelect }: CharacterCardProps) {
  const primaryImage = getPrimaryImage(character);
  const portraitUrl = toAssetUrl(primaryImage?.imagePath);
  const imageCount = character.images.length;
  const alias = character.alias.trim();
  const groupName = character.groupName.trim();

  return (
    <button
      type="button"
      aria-pressed={selected}
      onClick={() => onSelect(character.id)}
      className={`group flex w-full items-center gap-3 rounded-xl border p-2.5 text-left transition ${
        selected
          ? 'border-amber-600/60 bg-amber-500/10 ring-1 ring-amber-600/30'
          : 'border-current/12 bg-current/[0.02] hover:border-current/25 hover:bg-current/[0.05]'
      }`}
    >
      <div className="relative h-12 w-12 shrink-0 overflow-hidden rounded-lg border border-current/10 bg-current/5">
        {portraitUrl ? (
          <img
            src={portraitUrl}
            alt={character.name}
            className="h-full w-full object-cover"
          />
        ) : (
          <div
            className={`flex h-full w-full items-center justify-center text-base font-semibold ${getPaletteClass(
              character.id || character.name,
            )}`}
          >
            {getInitial(character.name)}
          </div>
        )}
      </div>

      <div className="min-w-0 flex-1">
        <div className="flex items-center justify-between gap-2">
          <span className="truncate text-sm font-semibold">{character.name}</span>
          <span className="inline-flex shrink-0 items-center gap-0.5 rounded-full bg-current/8 px-1.5 py-0.5 text-[11px] opacity-75">
            <ImageIcon className="h-3 w-3" />
            <span>{imageCount} 張</span>
          </span>
        </div>

        {alias && (
          <p className="mt-0.5 truncate text-xs opacity-70">{alias}</p>
        )}

        {groupName && (
          <div className="mt-1 flex items-center gap-1.5">
            <span className="inline-block max-w-full truncate rounded-md bg-current/10 px-1.5 py-0.5 text-[11px] font-medium opacity-80">
              {groupName}
            </span>
          </div>
        )}
      </div>
    </button>
  );
}
