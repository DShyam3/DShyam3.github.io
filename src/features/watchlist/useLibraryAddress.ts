import { useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { afterTyping } from '@/hooks/useChoice';
import { libraryViewFromParams, namesLibraryView, withLibraryView, type LibraryView } from './watchlist-shelves';

/**
 * Keeps the view of Library or Finished in the address, replaced rather than pushed: a filter adds no Back
 * step, and an open title's parameter and the entry's history state stay. When the address changes by
 * itself, by Back or a press on the tab already open, `show` gets the view it names.
 */
export function useLibraryAddress(
  view: LibraryView,
  show: (view: LibraryView) => void,
  { fixedShelf, paused = false }: { fixedShelf?: 'Finished'; paused?: boolean } = {},
): void {
  const [params, setParams] = useSearchParams();
  // Typing reaches the address once it pauses (Safari refuses more than 100 replaceState calls in 30
  // seconds); clearing the box reaches it at once.
  const [query, setQuery] = useState(view.query);
  if (!view.query && query) setQuery('');
  useEffect(() => {
    if (query === view.query) return;
    return afterTyping(() => setQuery(view.query), 300);
  }, [view.query, query]);

  const next = withLibraryView(params, { ...view, query });
  if (fixedShelf) next.delete('shelf');
  const written = next.toString();
  const address = params.toString();

  const [read, setRead] = useState(address);
  if (address !== read) {
    setRead(address);
    if (address !== written && namesLibraryView(params)) {
      const asked = libraryViewFromParams(params, 'all', fixedShelf);
      setQuery(asked.query);
      show(asked);
    }
  }

  useEffect(() => {
    if (paused || written === address) return;
    setParams(new URLSearchParams(written), { replace: true, state: window.history.state?.usr });
  }, [paused, written, address, setParams]);
}
