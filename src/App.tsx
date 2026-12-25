import { useEffect, useState } from 'react';
import { CharacterFloatWindow } from './windows/CharacterFloatWindow';
import { MainWindow } from './windows/MainWindow';
import { MiniReaderWindow } from './windows/MiniReaderWindow';

type WindowRoute = 'main' | 'mini-reader' | 'character-float';

function resolveRoute(hash: string): WindowRoute {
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

export default function App() {
  const [route, setRoute] = useState<WindowRoute>(() =>
    resolveRoute(typeof window !== 'undefined' ? window.location.hash : ''),
  );

  useEffect(() => {
    const handleHashChange = () => {
      setRoute(resolveRoute(window.location.hash));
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
