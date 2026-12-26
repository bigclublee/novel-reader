import { useCallback, useEffect, useRef, useState } from 'react';
import { GripHorizontal, Home, Pin, PinOff, X } from 'lucide-react';
import { CharacterPanel } from '../features/characters/CharacterPanel';
import { api, onAppEvent } from '../lib/tauri';
import { getTheme, hexToRgba } from '../lib/themes';
import { DEFAULT_SETTINGS, type AppSettings } from '../types/models';

const WINDOW_LABEL = 'character-float';

export function CharacterFloatWindow() {
  const [settings, setSettings] = useState<AppSettings>(DEFAULT_SETTINGS);
  const [activeBookId, setActiveBookId] = useState<string | null>(null);
  const [bookTitle, setBookTitle] = useState<string | null>(null);

  const settingsRef = useRef<AppSettings>(settings);
  const opacitySaveTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  settingsRef.current = settings;

  useEffect(() => {
    return () => {
      if (opacitySaveTimerRef.current !== null) {
        clearTimeout(opacitySaveTimerRef.current);
      }
    };
  }, []);

  // Load initial settings and active book ID
  useEffect(() => {
    let active = true;

    void Promise.all([
      api.getSettings().catch(() => DEFAULT_SETTINGS),
      api.getActiveBookId().catch(() => null),
    ]).then(([loadedSettings, initialBookId]) => {
      if (!active) {
        return;
      }
      setSettings(loadedSettings);
      setActiveBookId(initialBookId);
    });

    return () => {
      active = false;
    };
  }, []);

  // Fetch followed book title whenever activeBookId changes
  useEffect(() => {
    if (!activeBookId) {
      setBookTitle(null);
      return;
    }

    let cancelled = false;
    void api
      .getBook(activeBookId)
      .then((book) => {
        if (!cancelled) {
          setBookTitle(book.title);
        }
      })
      .catch(() => {
        if (!cancelled) {
          setBookTitle(null);
        }
      });

    return () => {
      cancelled = true;
    };
  }, [activeBookId]);

  // Subscribe to cross-window active book & settings events
  useEffect(() => {
    let active = true;
    const unlisteners: Array<() => void> = [];

    const register = (promise: Promise<() => void>) => {
      void promise
        .then((fn) => {
          if (active) {
            unlisteners.push(fn);
          } else {
            fn();
          }
        })
        .catch(() => {
          // Ignore when event listener is unavailable
        });
    };

    register(
      onAppEvent.activeBookChanged((payload) => {
        if (active) {
          setActiveBookId(payload.bookId);
        }
      }),
    );

    register(
      onAppEvent.settingsUpdated((updated) => {
        if (active) {
          setSettings(updated);
        }
      }),
    );

    return () => {
      active = false;
      for (const fn of unlisteners) {
        fn();
      }
    };
  }, []);

  // Window bounds persistence in Tauri runtime (debounced 400ms)
  useEffect(() => {
    if (typeof window === 'undefined' || !('__TAURI_INTERNALS__' in window)) {
      return;
    }

    let cancelled = false;
    const unlisteners: Array<() => void> = [];
    let boundsTimer: ReturnType<typeof setTimeout> | null = null;

    void import('@tauri-apps/api/window')
      .then(async ({ getCurrentWindow }) => {
        const win = getCurrentWindow();
        const scheduleSaveBounds = () => {
          if (boundsTimer !== null) {
            clearTimeout(boundsTimer);
          }
          boundsTimer = setTimeout(() => {
            boundsTimer = null;
            void Promise.all([
              win.outerPosition(),
              win.innerSize(),
              win.scaleFactor(),
            ])
              .then(([pos, size, scale]) => {
                if (cancelled) {
                  return;
                }
                const safeScale = scale > 0 ? scale : 1;
                return api.saveWindowBounds(WINDOW_LABEL, {
                  x: Math.round(pos.x / safeScale),
                  y: Math.round(pos.y / safeScale),
                  width: Math.max(1, Math.round(size.width / safeScale)),
                  height: Math.max(1, Math.round(size.height / safeScale)),
                });
              })
              .catch(() => {
                // Ignore transient bounds save errors
              });
          }, 400);
        };

        const [unlistenMove, unlistenResize] = await Promise.all([
          win.onMoved(scheduleSaveBounds),
          win.onResized(scheduleSaveBounds),
        ]);

        if (cancelled) {
          unlistenMove();
          unlistenResize();
        } else {
          unlisteners.push(unlistenMove, unlistenResize);
        }
      })
      .catch(() => {
        // Ignore when Tauri window API is unavailable
      });

    return () => {
      cancelled = true;
      if (boundsTimer !== null) {
        clearTimeout(boundsTimer);
      }
      for (const fn of unlisteners) {
        fn();
      }
    };
  }, []);

  const handleToggleAlwaysOnTop = useCallback(() => {
    const nextPinned = !settingsRef.current.charFloatAlwaysOnTop;
    setSettings((prev) => ({ ...prev, charFloatAlwaysOnTop: nextPinned }));
    void api.setWindowAlwaysOnTop(WINDOW_LABEL, nextPinned).catch(() => {});
  }, []);

  const handleOpacityChange = useCallback((value: number) => {
    const clamped = Math.min(1, Math.max(0.3, value));
    const next: AppSettings = {
      ...settingsRef.current,
      charFloatOpacity: clamped,
    };
    setSettings(next);
    if (opacitySaveTimerRef.current !== null) {
      clearTimeout(opacitySaveTimerRef.current);
    }
    opacitySaveTimerRef.current = setTimeout(() => {
      opacitySaveTimerRef.current = null;
      void api.saveSettings(next).catch(() => {});
    }, 250);
  }, []);

  const handleClose = useCallback(() => {
    void api.closeWindow(WINDOW_LABEL).catch(async () => {
      if (typeof window !== 'undefined' && '__TAURI_INTERNALS__' in window) {
        try {
          const { getCurrentWindow } = await import('@tauri-apps/api/window');
          await getCurrentWindow().close();
        } catch {
          // Ignore close errors
        }
      }
    });
  }, []);

  const theme = getTheme(settings.theme);
  const bgRgba = hexToRgba(theme.bgRgb, settings.charFloatOpacity);

  return (
    <div
      data-testid="character-float-window"
      style={{
        backgroundColor: bgRgba,
        color: theme.text,
        borderColor: theme.border,
      }}
      className="flex h-screen w-screen flex-col overflow-hidden rounded-xl border shadow-xl"
    >
      {/* Compact Top Drag Bar */}
      <header
        style={{ borderColor: theme.border }}
        className="flex h-9 shrink-0 items-center justify-between gap-2 border-b px-2.5 text-xs"
      >
        <div
          data-tauri-drag-region
          className="flex h-full min-w-0 flex-1 cursor-move items-center gap-1.5 select-none"
        >
          <GripHorizontal
            data-tauri-drag-region
            className="h-3.5 w-3.5 shrink-0 opacity-55"
          />
          <span
            data-tauri-drag-region
            className="truncate font-semibold"
            title={bookTitle ? `人物對照 · ${bookTitle}` : '人物對照'}
          >
            {bookTitle ? `人物對照 · ${bookTitle}` : '人物對照'}
          </span>
        </div>

        <div className="flex shrink-0 items-center gap-1">
          <button
            type="button"
            onClick={handleToggleAlwaysOnTop}
            aria-label={settings.charFloatAlwaysOnTop ? '取消置頂' : '視窗置頂'}
            title={settings.charFloatAlwaysOnTop ? '取消置頂' : '視窗置頂'}
            className={`inline-flex items-center justify-center rounded p-1 transition hover:bg-current/10 ${
              settings.charFloatAlwaysOnTop ? 'opacity-100' : 'opacity-50'
            }`}
          >
            {settings.charFloatAlwaysOnTop ? (
              <Pin className="h-3.5 w-3.5" />
            ) : (
              <PinOff className="h-3.5 w-3.5" />
            )}
          </button>

          <input
            type="range"
            min={0.3}
            max={1.0}
            step={0.05}
            value={settings.charFloatOpacity}
            aria-label="背景透明度"
            title={`透明度 ${Math.round(settings.charFloatOpacity * 100)}%`}
            onChange={(e) => handleOpacityChange(Number(e.target.value))}
            className="h-1.5 w-14 cursor-pointer accent-amber-600"
          />

          <button
            type="button"
            onClick={() => void api.focusMainWindow()}
            aria-label="返回主視窗"
            title="返回主視窗"
            className="inline-flex items-center justify-center rounded p-1 opacity-80 transition hover:bg-current/10 hover:opacity-100"
          >
            <Home className="h-3.5 w-3.5" />
          </button>

          <button
            type="button"
            onClick={handleClose}
            aria-label="關閉人物視窗"
            title="關閉人物視窗"
            className="inline-flex items-center justify-center rounded p-1 opacity-85 transition hover:bg-rose-500/20 hover:text-rose-500 hover:opacity-100"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      </header>

      {/* Character Panel Body */}
      <div className="min-h-0 flex-1 overflow-hidden">
        <CharacterPanel bookId={activeBookId} layout="float" />
      </div>
    </div>
  );
}

export default CharacterFloatWindow;
