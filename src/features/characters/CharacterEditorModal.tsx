import { useCallback, useEffect, useRef, useState } from 'react';
import { ClipboardPaste, ImagePlus, Trash2, Upload, X } from 'lucide-react';
import { api, pickImageFiles, toAssetUrl } from '../../lib/tauri';
import type { CharacterWithImages } from '../../types/models';

export interface CharacterEditorModalProps {
  open: boolean;
  bookId: string;
  character: CharacterWithImages | null;
  onClose: () => void;
  onSaved: (characterId: string) => Promise<void> | void;
}

type PendingImage =
  | {
      localId: string;
      kind: 'path';
      sourcePath: string;
      previewUrl: string | null;
      label: string;
    }
  | {
      localId: string;
      kind: 'bytes';
      bytes: number[];
      extHint: string;
      previewUrl: string | null;
      label: string;
      fileName: string;
    };

const GROUP_SUGGESTIONS = ['主要角色', '配角', '反派', '勢力／組織'];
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

function makeObjectUrl(file: File): string | null {
  try {
    if (typeof URL !== 'undefined' && typeof URL.createObjectURL === 'function') {
      return URL.createObjectURL(file);
    }
  } catch {
    // Ignore in environments without createObjectURL
  }
  return null;
}

function revokeObjectUrl(url: string | null) {
  if (!url || !url.startsWith('blob:')) {
    return;
  }
  try {
    if (typeof URL !== 'undefined' && typeof URL.revokeObjectURL === 'function') {
      URL.revokeObjectURL(url);
    }
  } catch {
    // Ignore
  }
}

export function CharacterEditorModal({
  open,
  bookId,
  character,
  onClose,
  onSaved,
}: CharacterEditorModalProps) {
  const isEdit = character !== null;

  const [name, setName] = useState('');
  const [alias, setAlias] = useState('');
  const [groupName, setGroupName] = useState('');
  const [notes, setNotes] = useState('');
  const [pendingImages, setPendingImages] = useState<PendingImage[]>([]);
  const [isDraggingOver, setIsDraggingOver] = useState(false);
  const [saving, setSaving] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const objectUrlsRef = useRef<string[]>([]);
  const createdCharacterIdRef = useRef<string | null>(null);
  const uploadedImageCountRef = useRef<number>(0);

  const clearPendingImages = useCallback(() => {
    for (const url of objectUrlsRef.current) {
      revokeObjectUrl(url);
    }
    objectUrlsRef.current = [];
    setPendingImages([]);
  }, []);

  useEffect(() => {
    if (!open) {
      clearPendingImages();
      createdCharacterIdRef.current = null;
      uploadedImageCountRef.current = 0;
      setErrorMessage(null);
      setIsDraggingOver(false);
      return;
    }
    setName(character?.name ?? '');
    setAlias(character?.alias ?? '');
    setGroupName(character?.groupName ?? '');
    setNotes(character?.notes ?? '');
    createdCharacterIdRef.current = null;
    uploadedImageCountRef.current = 0;
    clearPendingImages();
    setErrorMessage(null);
  }, [open, character, clearPendingImages]);

  useEffect(() => {
    return () => {
      for (const url of objectUrlsRef.current) {
        revokeObjectUrl(url);
      }
      objectUrlsRef.current = [];
    };
  }, []);

  const stageImageFiles = useCallback(async (files: File[]) => {
    const validFiles = files.filter(
      (file) => file.type.startsWith('image/') || isImagePath(file.name),
    );
    if (validFiles.length === 0) {
      return;
    }

    try {
      const staged: PendingImage[] = [];
      for (const file of validFiles) {
        const bytes = await readFileToBytes(file);
        const previewUrl = makeObjectUrl(file);
        if (previewUrl) {
          objectUrlsRef.current.push(previewUrl);
        }
        staged.push({
          localId: `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
          kind: 'bytes',
          bytes,
          extHint: inferExtHint(file),
          previewUrl,
          label: '',
          fileName: file.name || '剪貼簿圖片',
        });
      }
      setPendingImages((prev) => [...prev, ...staged]);
      setErrorMessage(null);
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : '讀取圖片失敗');
    }
  }, []);

  const stageImagePaths = useCallback((paths: string[]) => {
    const validPaths = paths.filter(isImagePath);
    if (validPaths.length === 0) {
      return;
    }
    const staged: PendingImage[] = validPaths.map((sourcePath) => ({
      localId: `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
      kind: 'path',
      sourcePath,
      previewUrl: toAssetUrl(sourcePath),
      label: '',
    }));
    setPendingImages((prev) => [...prev, ...staged]);
    setErrorMessage(null);
  }, []);

  // Ctrl+V clipboard paste listener while modal is open
  useEffect(() => {
    if (!open) {
      return;
    }

    const handlePaste = (event: ClipboardEvent) => {
      const files = extractImageFilesFromClipboard(event.clipboardData);
      if (files.length === 0) {
        return;
      }
      event.preventDefault();
      void stageImageFiles(files);
    };

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        onClose();
      }
    };

    window.addEventListener('paste', handlePaste);
    window.addEventListener('keydown', handleKeyDown);
    return () => {
      window.removeEventListener('paste', handlePaste);
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [open, onClose, stageImageFiles]);

  // Tauri native drag-and-drop while modal is open
  useEffect(() => {
    if (!open) {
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
            stageImagePaths(payload.paths);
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
  }, [open, stageImagePaths]);

  if (!open) {
    return null;
  }

  const handlePickFiles = async () => {
    try {
      const paths = await pickImageFiles();
      if (paths.length > 0) {
        stageImagePaths(paths);
      }
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : '無法開啟檔案選擇視窗');
    }
  };

  const handleFileInputChange = (event: React.ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(event.target.files ?? []);
    if (files.length > 0) {
      void stageImageFiles(files);
    }
    event.target.value = '';
  };

  const handleDropzoneDragOver = (event: React.DragEvent) => {
    event.preventDefault();
    setIsDraggingOver(true);
  };

  const handleDropzoneDragLeave = (event: React.DragEvent) => {
    if (!event.currentTarget.contains(event.relatedTarget as Node | null)) {
      setIsDraggingOver(false);
    }
  };

  const handleDropzoneDrop = (event: React.DragEvent) => {
    event.preventDefault();
    setIsDraggingOver(false);
    const files = Array.from(event.dataTransfer?.files ?? []);
    if (files.length > 0) {
      void stageImageFiles(files);
    }
  };

  const handleUpdatePendingLabel = (localId: string, label: string) => {
    setPendingImages((prev) =>
      prev.map((item) => (item.localId === localId ? { ...item, label } : item)),
    );
  };

  const handleRemovePendingImage = (localId: string) => {
    setPendingImages((prev) => {
      const target = prev.find((item) => item.localId === localId);
      if (target?.previewUrl) {
        revokeObjectUrl(target.previewUrl);
      }
      return prev.filter((item) => item.localId !== localId);
    });
  };

  const handleSubmit = async (event: React.FormEvent) => {
    event.preventDefault();
    const trimmedName = name.trim();
    if (!trimmedName) {
      setErrorMessage('請輸入角色名稱');
      return;
    }

    setSaving(true);
    setErrorMessage(null);
    try {
      let targetCharacterId: string;
      const existingImageCount = character?.images.length ?? 0;
      const existingCharacterId = character?.id ?? createdCharacterIdRef.current;

      if (existingCharacterId) {
        const updated = await api.updateCharacter({
          characterId: existingCharacterId,
          bookId,
          name: trimmedName,
          alias: alias.trim(),
          groupName: groupName.trim(),
          notes: notes.trim(),
        });
        targetCharacterId = updated.id;
      } else {
        const created = await api.createCharacter({
          bookId,
          name: trimmedName,
          alias: alias.trim(),
          groupName: groupName.trim(),
          notes: notes.trim(),
        });
        targetCharacterId = created.id;
        createdCharacterIdRef.current = created.id;
      }

      const imagesToUpload = [...pendingImages];
      for (const img of imagesToUpload) {
        const isPrimary =
          existingImageCount === 0 && uploadedImageCountRef.current === 0;
        if (img.kind === 'path') {
          await api.addCharacterImageFromPath({
            characterId: targetCharacterId,
            bookId,
            sourcePath: img.sourcePath,
            label: img.label.trim(),
            isPrimary,
          });
        } else {
          await api.addCharacterImageFromBytes({
            characterId: targetCharacterId,
            bookId,
            bytes: img.bytes,
            extHint: img.extHint,
            label: img.label.trim(),
            isPrimary,
          });
        }

        uploadedImageCountRef.current += 1;
        if (img.previewUrl) {
          revokeObjectUrl(img.previewUrl);
        }
        setPendingImages((prev) =>
          prev.filter((item) => item.localId !== img.localId),
        );
      }

      await onSaved(targetCharacterId);
      onClose();
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : '儲存角色失敗');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={isEdit ? '編輯角色' : '新增角色'}
      onClick={onClose}
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/55 p-4 backdrop-blur-xs"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="flex max-h-[90vh] w-full max-w-lg flex-col overflow-hidden rounded-2xl border border-stone-300/60 bg-stone-50 text-stone-900 shadow-2xl dark:border-stone-700 dark:bg-stone-900 dark:text-stone-100"
      >
        {/* Header */}
        <div className="flex items-center justify-between border-b border-stone-200 px-5 py-3.5 dark:border-stone-800">
          <h2 className="text-base font-semibold">
            {isEdit ? '編輯角色' : '新增角色'}
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="關閉視窗"
            className="rounded-lg p-1.5 opacity-70 transition hover:bg-stone-200/70 hover:opacity-100 dark:hover:bg-stone-800"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Form Body */}
        <form onSubmit={(e) => void handleSubmit(e)} className="flex min-h-0 flex-1 flex-col">
          <div className="flex-1 space-y-4 overflow-y-auto px-5 py-4">
            {errorMessage && (
              <div className="rounded-lg border border-rose-500/40 bg-rose-500/10 px-3 py-2 text-xs text-rose-600 dark:text-rose-300">
                {errorMessage}
              </div>
            )}

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div>
                <label
                  htmlFor="character-name-input"
                  className="mb-1 block text-xs font-medium opacity-80"
                >
                  角色名稱 *
                </label>
                <input
                  id="character-name-input"
                  type="text"
                  required
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="例如：林清風"
                  className="w-full rounded-lg border border-stone-300 bg-white px-3 py-2 text-sm outline-none focus:border-amber-600 dark:border-stone-700 dark:bg-stone-950"
                />
              </div>

              <div>
                <label
                  htmlFor="character-alias-input"
                  className="mb-1 block text-xs font-medium opacity-80"
                >
                  別名／稱號
                </label>
                <input
                  id="character-alias-input"
                  type="text"
                  value={alias}
                  onChange={(e) => setAlias(e.target.value)}
                  placeholder="例如：青衣劍客"
                  className="w-full rounded-lg border border-stone-300 bg-white px-3 py-2 text-sm outline-none focus:border-amber-600 dark:border-stone-700 dark:bg-stone-950"
                />
              </div>
            </div>

            <div>
              <label
                htmlFor="character-group-input"
                className="mb-1 block text-xs font-medium opacity-80"
              >
                分組
              </label>
              <input
                id="character-group-input"
                type="text"
                value={groupName}
                onChange={(e) => setGroupName(e.target.value)}
                placeholder="輸入或點選下方快速分組"
                className="w-full rounded-lg border border-stone-300 bg-white px-3 py-2 text-sm outline-none focus:border-amber-600 dark:border-stone-700 dark:bg-stone-950"
              />
              <div className="mt-1.5 flex flex-wrap gap-1.5">
                {GROUP_SUGGESTIONS.map((suggestion) => (
                  <button
                    key={suggestion}
                    type="button"
                    onClick={() => setGroupName(suggestion)}
                    className={`rounded-full px-2.5 py-0.5 text-xs transition ${
                      groupName === suggestion
                        ? 'bg-amber-600 text-white'
                        : 'bg-stone-200/80 text-stone-700 hover:bg-stone-300/80 dark:bg-stone-800 dark:text-stone-300 dark:hover:bg-stone-700'
                    }`}
                  >
                    {suggestion}
                  </button>
                ))}
              </div>
            </div>

            <div>
              <label
                htmlFor="character-notes-input"
                className="mb-1 block text-xs font-medium opacity-80"
              >
                角色筆記
              </label>
              <textarea
                id="character-notes-input"
                rows={4}
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                placeholder="記錄人物關係、外貌特徵、初次登場章節或伏筆..."
                className="w-full resize-y rounded-lg border border-stone-300 bg-white px-3 py-2 text-sm leading-relaxed outline-none focus:border-amber-600 dark:border-stone-700 dark:bg-stone-950"
              />
            </div>

            {/* Image Attachment Section */}
            <div>
              <div className="mb-1.5 flex items-center justify-between">
                <span className="text-xs font-medium opacity-80">角色圖片</span>
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => void handlePickFiles()}
                    className="inline-flex items-center gap-1 rounded-lg border border-stone-300 bg-white px-2.5 py-1 text-xs font-medium transition hover:bg-stone-100 dark:border-stone-700 dark:bg-stone-800 dark:hover:bg-stone-700"
                  >
                    <ImagePlus className="h-3.5 w-3.5" />
                    <span>從電腦選擇圖片</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => fileInputRef.current?.click()}
                    className="inline-flex items-center gap-1 rounded-lg border border-stone-300/80 px-2 py-1 text-xs opacity-80 transition hover:bg-stone-100 dark:border-stone-700 dark:hover:bg-stone-800"
                  >
                    <Upload className="h-3.5 w-3.5" />
                    <span>瀏覽</span>
                  </button>
                </div>
              </div>

              <input
                ref={fileInputRef}
                type="file"
                accept="image/*"
                multiple
                onChange={handleFileInputChange}
                className="hidden"
              />

              <div
                onDragOver={handleDropzoneDragOver}
                onDragLeave={handleDropzoneDragLeave}
                onDrop={handleDropzoneDrop}
                className={`flex flex-col items-center justify-center rounded-xl border-2 border-dashed px-4 py-5 text-center transition ${
                  isDraggingOver
                    ? 'border-amber-500 bg-amber-500/10'
                    : 'border-stone-300 bg-stone-100/60 dark:border-stone-700 dark:bg-stone-800/40'
                }`}
              >
                <ClipboardPaste className="mb-1.5 h-5 w-5 opacity-55" />
                <p className="text-xs font-medium">
                  拖曳圖片檔案到此處，或直接按 <kbd className="rounded bg-stone-200 px-1 py-0.5 text-[11px] dark:bg-stone-700">Ctrl+V</kbd> 貼上剪貼簿圖片
                </p>
                <p className="mt-1 text-[11px] opacity-60">
                  支援 PNG / JPG / WebP / GIF，可一次加入多張立繪
                </p>
              </div>

              {pendingImages.length > 0 && (
                <div className="mt-3 space-y-2">
                  <p className="text-[11px] font-medium opacity-70">
                    待加入圖片（{pendingImages.length} 張）
                  </p>
                  {pendingImages.map((img) => (
                    <div
                      key={img.localId}
                      className="flex items-center gap-2.5 rounded-lg border border-stone-200 bg-white p-2 dark:border-stone-700 dark:bg-stone-950"
                    >
                      <div className="flex h-12 w-12 shrink-0 items-center justify-center overflow-hidden rounded-md bg-stone-100 dark:bg-stone-800">
                        {img.previewUrl ? (
                          <img
                            src={img.previewUrl}
                            alt={img.label || '待加入圖片預覽'}
                            className="h-full w-full object-cover"
                          />
                        ) : (
                          <ImagePlus className="h-4 w-4 opacity-50" />
                        )}
                      </div>

                      <div className="min-w-0 flex-1">
                        <input
                          type="text"
                          value={img.label}
                          onChange={(e) =>
                            handleUpdatePendingLabel(img.localId, e.target.value)
                          }
                          placeholder="圖片標籤（選填，如：常服、戰鬥）"
                          className="w-full rounded-md border border-stone-200 bg-transparent px-2 py-1 text-xs outline-none focus:border-amber-600 dark:border-stone-700"
                        />
                        <p className="mt-0.5 truncate text-[10px] opacity-55">
                          {img.kind === 'path'
                            ? img.sourcePath
                            : `${img.fileName} (${img.extHint.toUpperCase()})`}
                        </p>
                      </div>

                      <button
                        type="button"
                        onClick={() => handleRemovePendingImage(img.localId)}
                        aria-label="移除待加入圖片"
                        className="rounded-md p-1.5 text-rose-500 transition hover:bg-rose-500/10"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>

          {/* Footer */}
          <div className="flex items-center justify-end gap-2 border-t border-stone-200 px-5 py-3 dark:border-stone-800">
            <button
              type="button"
              disabled={saving}
              onClick={onClose}
              className="rounded-lg border border-stone-300 px-3.5 py-1.5 text-sm transition hover:bg-stone-100 dark:border-stone-700 dark:hover:bg-stone-800"
            >
              取消
            </button>
            <button
              type="submit"
              disabled={saving}
              className="rounded-lg bg-amber-600 px-4 py-1.5 text-sm font-medium text-white transition hover:bg-amber-700 disabled:opacity-50"
            >
              {saving ? '儲存中...' : '儲存角色'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
