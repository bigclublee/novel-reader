import { useCallback, useEffect, useState } from 'react';
import {
  ArrowLeft,
  ChevronLeft,
  ChevronRight,
  ImagePlus,
  Pencil,
  Star,
  Trash2,
  Upload,
  ZoomIn,
} from 'lucide-react';
import { getPrimaryImage } from '../../lib/pagination';
import { api, pickImageFiles, toAssetUrl } from '../../lib/tauri';
import type { CharacterWithImages } from '../../types/models';

export interface CharacterGalleryProps {
  bookId: string;
  character: CharacterWithImages;
  onEdit: (character: CharacterWithImages) => void;
  onDeleted: (characterId: string) => void;
  onRefresh: () => Promise<void>;
  onOpenLightbox: (src: string, caption?: string) => void;
  onBack?: () => void;
  hideBackOnWide?: boolean;
  enableGlobalInput?: boolean;
  onError?: (message: string) => void;
}

const IMAGE_PATH_REGEX = /\.(png|jpe?g|webp|gif)$/i;

function isImagePath(filePath: string): boolean {
  return IMAGE_PATH_REGEX.test(filePath.trim());
}

function inferExtHint(file: File): string {
  const mime = file.type.toLowerCase();
  if (mime === 'image/png') return 'png';
  if (mime === 'image/jpeg' || mime === 'image/jpg') return 'jpg';
  if (mime === 'image/webp') return 'webp';
  if (mime === 'image/gif') return 'gif';
  const match = file.name.match(/\.([a-z0-9]+)$/i);
  if (match) {
    const ext = match[1].toLowerCase();
    if (ext === 'jpeg' || ext === 'jpg') return 'jpg';
    if (ext === 'png' || ext === 'webp' || ext === 'gif') return ext;
  }
  return 'png';
}

async function readFileToBytes(file: File): Promise<number[]> {
  if (typeof file.arrayBuffer === 'function') {
    const buffer = await file.arrayBuffer();
    return Array.from(new Uint8Array(buffer));
  }
  return new Promise<number[]>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      if (reader.result instanceof ArrayBuffer) {
        resolve(Array.from(new Uint8Array(reader.result)));
      } else {
        reject(new Error('無法讀取圖片位元組'));
      }
    };
    reader.onerror = () => reject(reader.error ?? new Error('無法讀取圖片檔案'));
    reader.readAsArrayBuffer(file);
  });
}

function extractImageFilesFromClipboard(clipboardData: DataTransfer | null): File[] {
  if (!clipboardData) {
    return [];
  }
  const files: File[] = [];
  if (clipboardData.items) {
    for (const item of Array.from(clipboardData.items)) {
      if (item.type && item.type.startsWith('image/')) {
        const file = item.getAsFile();
        if (file) {
          files.push(file);
        }
      }
    }
  }
  if (files.length === 0 && clipboardData.files) {
    for (const file of Array.from(clipboardData.files)) {
      if (file.type.startsWith('image/') || isImagePath(file.name)) {
        files.push(file);
      }
    }
  }
  return files;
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

export function CharacterGallery({
  bookId,
  character,
  onEdit,
  onDeleted,
  onRefresh,
  onOpenLightbox,
  onBack,
  hideBackOnWide = false,
  enableGlobalInput = true,
  onError,
}: CharacterGalleryProps) {
  const [activeImageId, setActiveImageId] = useState<string | null>(
    () => getPrimaryImage(character)?.id ?? null,
  );
  const [confirmDeleteChar, setConfirmDeleteChar] = useState(false);
  const [busy, setBusy] = useState(false);
  const [isDraggingOver, setIsDraggingOver] = useState(false);

  // Sync activeImageId when character or its images change
  useEffect(() => {
    setConfirmDeleteChar(false);
    setActiveImageId((prev) => {
      if (prev && character.images.some((img) => img.id === prev)) {
        return prev;
      }
      return getPrimaryImage(character)?.id ?? null;
    });
  }, [character]);

  const images = character.images;
  const activeIndex = Math.max(
    0,
    images.findIndex((img) => img.id === activeImageId),
  );
  const activeImage = images.length > 0 ? images[activeIndex] ?? images[0] : null;
  const activeUrl = toAssetUrl(activeImage?.imagePath);

  const reportError = useCallback(
    (err: unknown, fallback: string) => {
      const msg = err instanceof Error ? err.message : fallback;
      onError?.(msg);
    },
    [onError],
  );

  const attachImageFiles = useCallback(
    async (files: File[]) => {
      const imageFiles = files.filter(
        (file) => file.type.startsWith('image/') || isImagePath(file.name),
      );
      if (imageFiles.length === 0) {
        return;
      }
      setBusy(true);
      try {
        let lastCreatedId: string | null = null;
        for (let i = 0; i < imageFiles.length; i += 1) {
          const file = imageFiles[i];
          const bytes = await readFileToBytes(file);
          const created = await api.addCharacterImageFromBytes({
            characterId: character.id,
            bookId,
            bytes,
            extHint: inferExtHint(file),
            label: '',
            isPrimary: character.images.length === 0 && i === 0,
          });
          lastCreatedId = created.id;
        }
        await onRefresh();
        if (lastCreatedId) {
          setActiveImageId(lastCreatedId);
        }
      } catch (err) {
        reportError(err, '新增圖片失敗');
      } finally {
        setBusy(false);
      }
    },
    [bookId, character.id, character.images.length, onRefresh, reportError],
  );

  const attachImagePaths = useCallback(
    async (paths: string[]) => {
      const validPaths = paths.filter(isImagePath);
      if (validPaths.length === 0) {
        return;
      }
      setBusy(true);
      try {
        let lastCreatedId: string | null = null;
        for (let i = 0; i < validPaths.length; i += 1) {
          const created = await api.addCharacterImageFromPath({
            characterId: character.id,
            bookId,
            sourcePath: validPaths[i],
            label: '',
            isPrimary: character.images.length === 0 && i === 0,
          });
          lastCreatedId = created.id;
        }
        await onRefresh();
        if (lastCreatedId) {
          setActiveImageId(lastCreatedId);
        }
      } catch (err) {
        reportError(err, '新增圖片失敗');
      } finally {
        setBusy(false);
      }
    },
    [bookId, character.id, character.images.length, onRefresh, reportError],
  );

  // Quick Ctrl+V paste to attach image directly to selected character
  useEffect(() => {
    if (!enableGlobalInput) {
      return;
    }

    const handlePaste = (event: ClipboardEvent) => {
      if (isEditableElement(event.target)) {
        return;
      }
      const files = extractImageFilesFromClipboard(event.clipboardData);
      if (files.length === 0) {
        return;
      }
      event.preventDefault();
      void attachImageFiles(files);
    };

    window.addEventListener('paste', handlePaste);
    return () => window.removeEventListener('paste', handlePaste);
  }, [attachImageFiles, enableGlobalInput]);

  // Tauri native drag-and-drop onto the gallery view
  useEffect(() => {
    if (!enableGlobalInput) {
      return;
    }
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
            void attachImagePaths(payload.paths);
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
      unlisten?.();
    };
  }, [attachImagePaths, enableGlobalInput]);

  const handlePickImages = async () => {
    try {
      const paths = await pickImageFiles();
      if (paths.length > 0) {
        await attachImagePaths(paths);
      }
    } catch (err) {
      reportError(err, '開啟圖片選擇視窗失敗');
    }
  };

  const handlePrevImage = () => {
    if (images.length <= 1) {
      return;
    }
    const nextIdx = (activeIndex - 1 + images.length) % images.length;
    setActiveImageId(images[nextIdx].id);
  };

  const handleNextImage = () => {
    if (images.length <= 1) {
      return;
    }
    const nextIdx = (activeIndex + 1) % images.length;
    setActiveImageId(images[nextIdx].id);
  };

  const handleSetPrimary = async () => {
    if (!activeImage || activeImage.isPrimary) {
      return;
    }
    setBusy(true);
    try {
      await api.setPrimaryCharacterImage(character.id, bookId, activeImage.id);
      await onRefresh();
    } catch (err) {
      reportError(err, '設定主圖失敗');
    } finally {
      setBusy(false);
    }
  };

  const handleDeleteCurrentImage = async () => {
    if (!activeImage) {
      return;
    }
    setBusy(true);
    try {
      await api.deleteCharacterImage(activeImage.id, bookId);
      await onRefresh();
    } catch (err) {
      reportError(err, '刪除圖片失敗');
    } finally {
      setBusy(false);
    }
  };

  const handleDeleteCharacter = async () => {
    setBusy(true);
    try {
      await api.deleteCharacter(character.id, bookId);
      onDeleted(character.id);
    } catch (err) {
      reportError(err, '刪除角色失敗');
    } finally {
      setBusy(false);
    }
  };

  const handleHtmlDragOver = (event: React.DragEvent) => {
    event.preventDefault();
    setIsDraggingOver(true);
  };

  const handleHtmlDragLeave = (event: React.DragEvent) => {
    if (!event.currentTarget.contains(event.relatedTarget as Node | null)) {
      setIsDraggingOver(false);
    }
  };

  const handleHtmlDrop = (event: React.DragEvent) => {
    event.preventDefault();
    setIsDraggingOver(false);
    const files = Array.from(event.dataTransfer?.files ?? []);
    if (files.length > 0) {
      void attachImageFiles(files);
    }
  };

  return (
    <div
      onDragOver={handleHtmlDragOver}
      onDragLeave={handleHtmlDragLeave}
      onDrop={handleHtmlDrop}
      className={`relative flex h-full min-h-0 flex-col overflow-y-auto p-3 transition ${
        isDraggingOver ? 'ring-2 ring-inset ring-amber-500/70 bg-amber-500/5' : ''
      }`}
    >
      {/* Top navigation & actions */}
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        {onBack ? (
          <>
            <button
              type="button"
              onClick={onBack}
              className={`inline-flex items-center gap-1 rounded-lg px-2 py-1 text-xs font-medium opacity-80 transition hover:bg-current/10 hover:opacity-100 ${
                hideBackOnWide ? 'min-[560px]:hidden' : ''
              }`}
            >
              <ArrowLeft className="h-3.5 w-3.5" />
              <span>返回列表</span>
            </button>
            {hideBackOnWide && (
              <span className="hidden text-xs font-medium opacity-60 min-[560px]:inline">
                角色詳情
              </span>
            )}
          </>
        ) : (
          <span className="text-xs font-medium opacity-60">角色詳情</span>
        )}

        <div className="flex items-center gap-1">
          <button
            type="button"
            disabled={busy}
            onClick={() => void handlePickImages()}
            title="新增圖片"
            className="inline-flex items-center gap-1 rounded-lg border border-current/15 px-2 py-1 text-xs transition hover:bg-current/10 disabled:opacity-50"
          >
            <ImagePlus className="h-3.5 w-3.5" />
            <span>新增圖片</span>
          </button>
          <button
            type="button"
            disabled={busy}
            onClick={() => onEdit(character)}
            title="編輯角色"
            aria-label="編輯角色"
            className="inline-flex items-center justify-center rounded-lg border border-current/15 p-1.5 text-xs transition hover:bg-current/10 disabled:opacity-50"
          >
            <Pencil className="h-3.5 w-3.5" />
          </button>
          {!confirmDeleteChar ? (
            <button
              type="button"
              disabled={busy}
              onClick={() => setConfirmDeleteChar(true)}
              title="刪除角色"
              aria-label="刪除角色"
              className="inline-flex items-center justify-center rounded-lg border border-current/15 p-1.5 text-xs text-rose-500 transition hover:bg-rose-500/10 disabled:opacity-50"
            >
              <Trash2 className="h-3.5 w-3.5" />
            </button>
          ) : (
            <div className="inline-flex items-center gap-1 rounded-lg border border-rose-500/40 bg-rose-500/10 px-1.5 py-0.5 text-xs">
              <button
                type="button"
                disabled={busy}
                onClick={() => void handleDeleteCharacter()}
                className="font-semibold text-rose-600 hover:underline dark:text-rose-400"
              >
                確認刪除
              </button>
              <button
                type="button"
                disabled={busy}
                onClick={() => setConfirmDeleteChar(false)}
                className="opacity-75 hover:opacity-100"
              >
                取消
              </button>
            </div>
          )}
        </div>
      </div>

      {/* Portrait Stage */}
      <div className="relative overflow-hidden rounded-xl border border-current/15 bg-current/[0.04]">
        {activeImage && activeUrl ? (
          <>
            <div className="relative flex aspect-[4/3] w-full items-center justify-center bg-black/5">
              <button
                type="button"
                onClick={() =>
                  onOpenLightbox(
                    activeUrl,
                    activeImage.label
                      ? `${character.name} — ${activeImage.label}`
                      : character.name,
                  )
                }
                aria-label="放大檢視角色圖片"
                className="group relative flex h-full w-full items-center justify-center overflow-hidden"
              >
                <img
                  src={activeUrl}
                  alt={activeImage.label || character.name}
                  className="max-h-full max-w-full object-contain transition duration-200 group-hover:scale-[1.02]"
                />
                <span className="pointer-events-none absolute right-2 bottom-2 inline-flex items-center gap-1 rounded-md bg-black/55 px-2 py-1 text-[11px] text-white opacity-0 transition group-hover:opacity-100">
                  <ZoomIn className="h-3 w-3" />
                  <span>放大</span>
                </span>
              </button>

              {images.length > 1 && (
                <>
                  <button
                    type="button"
                    aria-label="上一張圖片"
                    onClick={handlePrevImage}
                    className="absolute top-1/2 left-2 -translate-y-1/2 rounded-full bg-black/50 p-1.5 text-white transition hover:bg-black/70"
                  >
                    <ChevronLeft className="h-4 w-4" />
                  </button>
                  <button
                    type="button"
                    aria-label="下一張圖片"
                    onClick={handleNextImage}
                    className="absolute top-1/2 right-2 -translate-y-1/2 rounded-full bg-black/50 p-1.5 text-white transition hover:bg-black/70"
                  >
                    <ChevronRight className="h-4 w-4" />
                  </button>
                </>
              )}
            </div>

            {/* Active Image Meta Bar */}
            <div className="flex items-center justify-between gap-2 border-t border-current/10 px-2.5 py-2 text-xs">
              <div className="flex min-w-0 items-center gap-1.5">
                <span className="truncate font-medium">
                  {activeImage.label.trim() || `圖片 ${activeIndex + 1}`}
                </span>
                {activeImage.isPrimary && (
                  <span className="shrink-0 rounded bg-amber-500/20 px-1.5 py-0.5 text-[10px] font-semibold text-amber-700 dark:text-amber-300">
                    主圖
                  </span>
                )}
              </div>

              <div className="flex shrink-0 items-center gap-1">
                <button
                  type="button"
                  disabled={busy || activeImage.isPrimary}
                  onClick={() => void handleSetPrimary()}
                  aria-label="設為主圖"
                  className="inline-flex items-center gap-1 rounded-md px-2 py-1 text-[11px] transition hover:bg-current/10 disabled:cursor-default disabled:opacity-45"
                >
                  <Star
                    className={`h-3.5 w-3.5 ${
                      activeImage.isPrimary ? 'fill-amber-500 text-amber-500' : ''
                    }`}
                  />
                  <span>{activeImage.isPrimary ? '已為主圖' : '設為主圖'}</span>
                </button>
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => void handleDeleteCurrentImage()}
                  aria-label="刪除此圖片"
                  title="刪除此圖片"
                  className="inline-flex items-center justify-center rounded-md p-1 text-rose-500 transition hover:bg-rose-500/10 disabled:opacity-45"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </button>
              </div>
            </div>
          </>
        ) : (
          <div className="flex flex-col items-center justify-center px-4 py-8 text-center">
            <Upload className="mb-2 h-7 w-7 opacity-40" />
            <p className="text-xs font-medium opacity-75">尚未設定角色圖片</p>
            <p className="mt-1 text-[11px] opacity-55">
              拖曳圖片至此、按 Ctrl+V 貼上，或點擊上方「新增圖片」
            </p>
          </div>
        )}
      </div>

      {/* Thumbnail Strip */}
      {images.length > 1 && (
        <div className="mt-2 flex gap-1.5 overflow-x-auto pb-1">
          {images.map((img, idx) => {
            const thumbUrl = toAssetUrl(img.imagePath);
            const isSelected = activeImage?.id === img.id;
            return (
              <button
                key={img.id}
                type="button"
                onClick={() => setActiveImageId(img.id)}
                aria-label={img.label || `切換至圖片 ${idx + 1}`}
                className={`relative h-12 w-12 shrink-0 overflow-hidden rounded-lg border transition ${
                  isSelected
                    ? 'border-amber-600 ring-2 ring-amber-500/40'
                    : 'border-current/15 opacity-70 hover:opacity-100'
                }`}
              >
                {thumbUrl && (
                  <img
                    src={thumbUrl}
                    alt={img.label || `${character.name} ${idx + 1}`}
                    className="h-full w-full object-cover"
                  />
                )}
                {img.isPrimary && (
                  <span className="absolute top-0.5 right-0.5 rounded-full bg-amber-500 p-0.5 text-white">
                    <Star className="h-2 w-2 fill-current" />
                  </span>
                )}
              </button>
            );
          })}
        </div>
      )}

      {/* Character Identity & Notes */}
      <div className="mt-4 space-y-2">
        <div className="flex flex-wrap items-center gap-2">
          <h3 className="text-base font-bold">{character.name}</h3>
          {character.groupName.trim() && (
            <span className="rounded-md bg-current/10 px-2 py-0.5 text-xs font-medium opacity-85">
              {character.groupName}
            </span>
          )}
        </div>

        {character.alias.trim() && (
          <p className="text-xs opacity-70">別名：{character.alias}</p>
        )}

        <div className="rounded-xl border border-current/10 bg-current/[0.03] p-3">
          <h4 className="mb-1.5 text-[11px] font-semibold tracking-wide opacity-60">
            角色筆記
          </h4>
          {character.notes.trim() ? (
            <p className="whitespace-pre-wrap text-sm leading-relaxed opacity-90">
              {character.notes}
            </p>
          ) : (
            <p className="text-xs italic opacity-50">尚未填寫角色筆記</p>
          )}
        </div>

        <p className="text-[11px] opacity-50">
          提示：可直接拖曳圖片或按 Ctrl+V 貼上，快速加入此角色的新立繪。
        </p>
      </div>
    </div>
  );
}
