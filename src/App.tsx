import { useEffect, useState } from 'react';
import { getCurrentWindow } from '@tauri-apps/api/window';
import { CharacterFloatWindow } from './windows/CharacterFloatWindow';
import { MainWindow } from './windows/MainWindow';
import { MiniReaderWindow } from './windows/MiniReaderWindow';

type WindowRoute = 'main' | 'mini-reader' | 'character-float';

function resolveRouteFromHash(hash: string): WindowRoute {
  const normalized = hash.replace(/^#/, '').trim();
  if (normalized === '/mini-reader' || normalized.startsWith('/mini-reader?')) {
    return 'mini-reader';
  }
  if (
    normalized === '/character-float' ||
    normalized.startsWith('/character-float?')
  ) {
    return 'character-float';
  }
  return 'main';
}

function resolveInitialRoute(): WindowRoute {
  if (typeof window !== 'undefined' && '__TAURI_INTERNALS__' in window) {
    try {
      const label = getCurrentWindow().label;
      if (label === 'mini-reader') {
        return 'mini-reader';
      }
      if (label === 'character-float') {
        return 'character-float';
      }
    } catch {
      // Fallback to hash routing
    }
  }
  return resolveRouteFromHash(
    typeof window !== 'undefined' ? window.location.hash : '',
  );
}

export default function App() {
  const [route, setRoute] = useState<WindowRoute>(resolveInitialRoute);

  useEffect(() => {
    const handleHashChange = () => {
      setRoute(resolveInitialRoute());
    };
    window.addEventListener('hashchange', handleHashChange);
    return () => window.removeEventListener('hashchange', handleHashChange);
  }, []);

  if (route === 'mini-reader') {
    return <MiniReaderWindow />;
  }
  if (route === 'character-float') {
    return <CharacterFloatWindow />;
  }
  return <MainWindow />;
}
