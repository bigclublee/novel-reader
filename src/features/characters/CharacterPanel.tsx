import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  BookOpen,
  ExternalLink,
  Plus,
  Search,
  Users,
  X,
} from 'lucide-react';
import { filterCharacters, getCharacterGroups } from '../../lib/pagination';
import { api, onAppEvent } from '../../lib/tauri';
import type { CharacterWithImages } from '../../types/models';
import { ImageLightbox } from '../reader/ImageLightbox';
import { CharacterCard } from './CharacterCard';
import { CharacterEditorModal } from './CharacterEditorModal';
import { CharacterGallery } from './CharacterGallery';

export interface CharacterPanelProps {
  bookId: string | null;
  layout: 'sidebar' | 'float';
  onClose?: () => void;
  onPopOut?: () => void;
}

export function CharacterPanel({
  bookId,
  layout,
  onClose,
  onPopOut,
}: CharacterPanelProps) {
  const [characters, setCharacters] = useState<CharacterWithImages[]>([]);
  const [loading, setLoading] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [query, setQuery] = useState('');
  const [activeGroup, setActiveGroup] = useState<string>('');
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [narrowShowDetail, setNarrowShowDetail] = useState(false);

  const [editorOpen, setEditorOpen] = useState(false);
  const [editingCharacter, setEditingCharacter] =
    useState<CharacterWithImages | null>(null);
  const [lightboxImage, setLightboxImage] = useState<{
    src: string;
    caption?: string;
  } | null>(null);

  const loadCharacters = useCallback(async (targetBookId: string) => {
    setLoading(true);
    try {
      const list = await api.listCharacters(targetBookId);
      setCharacters(list);
      setErrorMessage(null);
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : '無法載入角色清單');
    } finally {
      setLoading(false);
    }
  }, []);

  // Load when bookId changes
  useEffect(() => {
    if (!bookId) {
      setCharacters([]);
      setSelectedId(null);
      setNarrowShowDetail(false);
      setActiveGroup('');
      setQuery('');
      setErrorMessage(null);
      return;
    }
    setSelectedId(null);
    setNarrowShowDetail(false);
    setActiveGroup('');
    setQuery('');
    void loadCharacters(bookId);
  }, [bookId, loadCharacters]);

  // Subscribe to cross-window characters:updated events
  useEffect(() => {
    if (!bookId) {
      return;
    }

    let active = true;
    let unlisten: (() => void) | null = null;

    void onAppEvent
      .charactersUpdated((payload) => {
        if (!active || payload.bookId !== bookId) {
          return;
        }
        void loadCharacters(bookId);
      })
      .then((fn) => {
        if (active) {
          unlisten = fn;
        } else {
          fn();
        }
      })
      .catch(() => {
        // Ignore when event listener is unavailable
      });

    return () => {
      active = false;
      unlisten?.();
    };
  }, [bookId, loadCharacters]);

  const groups = useMemo(() => getCharacterGroups(characters), [characters]);

  // Reset activeGroup if that group no longer exists
  useEffect(() => {
    if (activeGroup && !groups.includes(activeGroup)) {
      setActiveGroup('');
    }
  }, [activeGroup, groups]);

  const filteredCharacters = useMemo(
    () =>
      filterCharacters(characters, {
        group: activeGroup || undefined,
        query,
      }),
    [characters, activeGroup, query],
  );

  const selectedCharacter = useMemo(
    () => characters.find((ch) => ch.id === selectedId) ?? null,
    [characters, selectedId],
  );

  // If selected character was deleted remotely, reset selection
  useEffect(() => {
    if (selectedId && !characters.some((ch) => ch.id === selectedId)) {
      setSelectedId(null);
      setNarrowShowDetail(false);
    }
  }, [characters, selectedId]);

  const handleRefresh = useCallback(async () => {
    if (!bookId) {
      return;
    }
    await loadCharacters(bookId);
  }, [bookId, loadCharacters]);

  const handleSelectCharacter = (characterId: string) => {
    setSelectedId(characterId);
    setNarrowShowDetail(true);
  };

  const handleOpenCreate = () => {
    setEditingCharacter(null);
    setEditorOpen(true);
  };

  const handleOpenEdit = (character: CharacterWithImages) => {
    setEditingCharacter(character);
    setEditorOpen(true);
  };

  const handleCharacterSaved = async (savedId: string) => {
    await handleRefresh();
    setSelectedId(savedId);
    setNarrowShowDetail(true);
  };

  const handleCharacterDeleted = (deletedId: string) => {
    setCharacters((prev) => prev.filter((ch) => ch.id !== deletedId));
    setSelectedId(null);
    setNarrowShowDetail(false);
  };

  const handlePopOut = () => {
    if (onPopOut) {
      onPopOut();
    } else {
      void api.openCharacterFloat();
    }
  };

  if (!bookId) {
    return (
      <div className="flex h-full flex-col items-center justify-center p-6 text-center">
        <BookOpen className="mb-3 h-9 w-9 opacity-35" />
        <p className="text-sm font-medium opacity-75">
          尚未開啟書籍，請先在主視窗開啟小說
        </p>
      </div>
    );
  }

  const listPane = (
    <div className="flex min-h-0 flex-1 flex-col">
      {/* Search + Group Pills */}
      <div className="shrink-0 space-y-2 border-b border-current/10 px-3 py-2.5">
        <div className="relative">
          <Search className="pointer-events-none absolute top-1/2 left-2.5 h-3.5 w-3.5 -translate-y-1/2 opacity-50" />
          <input
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="搜尋角色名稱、別名或筆記..."
            className="w-full rounded-lg border border-current/15 bg-current/[0.03] py-1.5 pr-7 pl-8 text-xs outline-none focus:border-amber-600/70"
          />
          {query && (
            <button
              type="button"
              onClick={() => setQuery('')}
              aria-label="清除搜尋"
              className="absolute top-1/2 right-2 -translate-y-1/2 opacity-55 hover:opacity-100"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          )}
        </div>

        {groups.length > 0 && (
          <div className="flex flex-wrap gap-1.5">
            <button
              type="button"
              onClick={() => setActiveGroup('')}
              className={`rounded-full px-2.5 py-0.5 text-[11px] font-medium transition ${
                activeGroup === ''
                  ? 'bg-amber-600 text-white'
                  : 'bg-current/8 opacity-75 hover:opacity-100'
              }`}
            >
              全部
            </button>
            {groups.map((group) => (
              <button
                key={group}
                type="button"
                onClick={() => setActiveGroup(group)}
                className={`rounded-full px-2.5 py-0.5 text-[11px] font-medium transition ${
                  activeGroup === group
                    ? 'bg-amber-600 text-white'
                    : 'bg-current/8 opacity-75 hover:opacity-100'
                }`}
              >
                {group}
              </button>
            ))}
          </div>
        )}
      </div>

      {/* Character List */}
      <div className="min-h-0 flex-1 space-y-2 overflow-y-auto p-3">
        {loading && characters.length === 0 ? (
          <p className="py-8 text-center text-xs opacity-60">正在載入角色...</p>
        ) : filteredCharacters.length === 0 ? (
          <div className="flex flex-col items-center justify-center py-10 text-center">
            <Users className="mb-2 h-8 w-8 opacity-30" />
            <p className="text-xs font-medium opacity-70">
              {characters.length === 0
                ? '尚未建立任何人物對照'
                : '找不到符合條件的角色'}
            </p>
            {characters.length === 0 && (
              <button
                type="button"
                onClick={handleOpenCreate}
                className="mt-3 inline-flex items-center gap-1 rounded-lg bg-amber-600 px-3 py-1.5 text-xs font-medium text-white transition hover:bg-amber-700"
              >
                <Plus className="h-3.5 w-3.5" />
                <span>建立第一位角色</span>
              </button>
            )}
          </div>
        ) : (
          filteredCharacters.map((character) => (
            <CharacterCard
              key={character.id}
              character={character}
              selected={character.id === selectedId}
              onSelect={handleSelectCharacter}
            />
          ))
        )}
      </div>
    </div>
  );

  return (
    <div className="flex h-full min-h-0 flex-col">
      {/* Top Bar */}
      <div className="flex shrink-0 items-center justify-between gap-2 border-b border-current/12 px-3 py-2.5">
        <div className="flex min-w-0 items-center gap-1.5">
          <Users className="h-4 w-4 shrink-0 opacity-75" />
          <h2 className="truncate text-sm font-semibold">人物對照</h2>
          <span className="rounded-full bg-current/10 px-1.5 py-0.5 text-[11px] font-medium opacity-75">
            {characters.length}
          </span>
        </div>

        <div className="flex shrink-0 items-center gap-1">
          <button
            type="button"
            onClick={handleOpenCreate}
            className="inline-flex items-center gap-1 rounded-lg bg-amber-600 px-2.5 py-1 text-xs font-medium text-white transition hover:bg-amber-700"
          >
            <Plus className="h-3.5 w-3.5" />
            <span>新增角色</span>
          </button>

          {layout === 'sidebar' && (
            <>
              {onPopOut && (
                <button
                  type="button"
                  onClick={handlePopOut}
                  title="彈出懸浮窗"
                  aria-label="彈出懸浮窗"
                  className="inline-flex items-center justify-center rounded-lg p-1.5 opacity-75 transition hover:bg-current/10 hover:opacity-100"
                >
                  <ExternalLink className="h-3.5 w-3.5" />
                </button>
              )}
              {onClose && (
                <button
                  type="button"
                  onClick={onClose}
                  title="關閉人物對照"
                  aria-label="關閉人物對照"
                  className="inline-flex items-center justify-center rounded-lg p-1.5 opacity-75 transition hover:bg-current/10 hover:opacity-100"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              )}
            </>
          )}
        </div>
      </div>

      {errorMessage && (
        <div className="flex shrink-0 items-center justify-between gap-2 border-b border-rose-500/30 bg-rose-500/10 px-3 py-1.5 text-xs text-rose-600 dark:text-rose-300">
          <span className="truncate">{errorMessage}</span>
          <button
            type="button"
            onClick={() => setErrorMessage(null)}
            aria-label="關閉錯誤提示"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      )}

      {/* Main Content Area */}
      {layout === 'sidebar' ? (
        selectedCharacter && narrowShowDetail ? (
          <CharacterGallery
            bookId={bookId}
            character={selectedCharacter}
            onEdit={handleOpenEdit}
            onDeleted={handleCharacterDeleted}
            onRefresh={handleRefresh}
            onOpenLightbox={(src, caption) => setLightboxImage({ src, caption })}
            onBack={() => setNarrowShowDetail(false)}
            enableGlobalInput={!editorOpen}
            onError={setErrorMessage}
          />
        ) : (
          listPane
        )
      ) : (
        /* Float layout: single pane on narrow windows, side-by-side on wide (>=560px) windows */
        <div className="min-h-0 flex-1 overflow-hidden min-[560px]:grid min-[560px]:grid-cols-[220px_1fr]">
          <div
            className={`h-full min-h-0 flex-col border-current/12 min-[560px]:flex min-[560px]:border-r ${
              selectedCharacter && narrowShowDetail ? 'hidden' : 'flex'
            }`}
          >
            {listPane}
          </div>

          <div
            className={`h-full min-h-0 flex-col min-[560px]:flex ${
              selectedCharacter && narrowShowDetail ? 'flex' : 'hidden'
            }`}
          >
            {selectedCharacter ? (
              <CharacterGallery
                bookId={bookId}
                character={selectedCharacter}
                onEdit={handleOpenEdit}
                onDeleted={handleCharacterDeleted}
                onRefresh={handleRefresh}
                onOpenLightbox={(src, caption) =>
                  setLightboxImage({ src, caption })
                }
                onBack={() => setNarrowShowDetail(false)}
                hideBackOnWide
                enableGlobalInput={!editorOpen}
                onError={setErrorMessage}
              />
            ) : (
              <div className="flex h-full flex-col items-center justify-center p-6 text-center opacity-55">
                <Users className="mb-2 h-8 w-8" />
                <p className="text-xs">請從左側選擇一位角色檢視立繪與筆記</p>
              </div>
            )}
          </div>
        </div>
      )}

      <CharacterEditorModal
        open={editorOpen}
        bookId={bookId}
        character={editingCharacter}
        onClose={() => setEditorOpen(false)}
        onSaved={handleCharacterSaved}
      />

      <ImageLightbox
        src={lightboxImage?.src ?? null}
        caption={lightboxImage?.caption}
        onClose={() => setLightboxImage(null)}
      />
    </div>
  );
}
