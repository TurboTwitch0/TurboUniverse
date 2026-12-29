import { useEffect, useState } from 'react';

export type CollectionLayout = 'grid' | 'list';

const layoutKey = 'turbo-universe-collection-layout';
const compactScreen = '(max-width: 700px)';

function parseLayout(value: string | null) {
  return value === 'grid' || value === 'list' ? value : null;
}

/** Follow the viewport until the visitor explicitly picks a layout. */
export function useCollectionLayout() {
  const [preference, setPreference] = useState<CollectionLayout | null>(() => {
    try { return parseLayout(localStorage.getItem(layoutKey)); }
    catch { return null; }
  });
  const [compact, setCompact] = useState(() => matchMedia(compactScreen).matches);

  useEffect(() => {
    const screen = matchMedia(compactScreen);
    const resize = () => setCompact(screen.matches);
    const sync = (event: StorageEvent) => {
      if (event.key === layoutKey || event.key === null) setPreference(parseLayout(event.newValue));
    };
    screen.addEventListener('change', resize);
    window.addEventListener('storage', sync);
    return () => {
      screen.removeEventListener('change', resize);
      window.removeEventListener('storage', sync);
    };
  }, []);

  function setLayout(layout: CollectionLayout) {
    setPreference(layout);
    try { localStorage.setItem(layoutKey, layout); }
    catch { /* Keep the choice for this visit when storage is unavailable. */ }
  }

  return [preference ?? (compact ? 'list' : 'grid'), setLayout] as const;
}
