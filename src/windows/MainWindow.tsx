import { useCallback, useEffect, useState } from 'react';
import { BookshelfView } from '../features/bookshelf/BookshelfView';
import { ReaderView } from '../features/reader/ReaderView';
import { api, onAppEvent } from '../lib/tauri';
import { getTheme } from '../lib/themes';
import { DEFAULT_SETTINGS, type AppSettings } from '../types/models';

export function MainWindow() {
  const [settings, setSettings] = useState<AppSettings>(DEFAULT_SETTINGS);
  const [openBookId, setOpenBookId] = useState<string | null>(null);

  useEffect(() => {
    let active = true;

    void api
      .getSettings()
      .then((loaded) => {
        if (active) {
          setSettings(loaded);
        }
      })
      .catch(() => {
        // Fallback to DEFAULT_SETTINGS when settings cannot be loaded
      });

    let unlisten: (() => void) | null = null;
    void onAppEvent
      .settingsUpdated((updated) => {
        if (active) {
          setSettings(updated);
        }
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
  }, []);

  const handleSaveSettings = useCallback((next: AppSettings) => {
    setSettings(next);
    void api.saveSettings(next).catch(() => {
      // Ignore transient save errors
    });
  }, []);

  const theme = getTheme(settings.theme);

  return (
    <div
      data-testid="main-window"
      style={{ backgroundColor: theme.bg, color: theme.text }}
      className="h-screen w-screen overflow-hidden"
    >
      {openBookId ? (
        <ReaderView
          bookId={openBookId}
          settings={settings}
          onUpdateSettings={handleSaveSettings}
          onBackToShelf={() => setOpenBookId(null)}
        />
      ) : (
        <BookshelfView onOpenBook={(bookId) => setOpenBookId(bookId)} />
      )}
    </div>
  );
}

export default MainWindow;
