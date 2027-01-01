import { useEffect, useRef } from 'react';
import { useNavigate, type NavigateFunction } from 'react-router-dom';
import type { TitleRef } from './title-ref';

export const titleSlug = (item: TitleRef) =>
  `${item.category === 'Movies' ? 'movie' : item.category === 'TV Shows' ? 'tv' : 'upcoming'}-${item.id}`;

export const previewSlug = (media: 'tv' | 'movie', id: number) => `tmdb-${media}-${id}`;

export function parseTitleSlug(slug: string) {
  const match = /^(tmdb-movie|tmdb-tv|movie|tv|upcoming)-([1-9]\d*)$/.exec(slug);
  if (!match || !Number.isSafeInteger(Number(match[2]))) return null;
  return {
    preview: match[1].startsWith('tmdb-'),
    category: match[1].endsWith('movie') ? 'Movies' as const : match[1].endsWith('tv') ? 'TV Shows' as const : 'Upcoming' as const,
    id: match[2],
  };
}

type Place = { search: string; state?: unknown };

const addressWith = (search: string, set: Record<string, string>, drop: string[]) => {
  const params = new URLSearchParams(search);
  for (const key of drop) params.delete(key);
  for (const [key, value] of Object.entries(set)) params.set(key, value);
  return { search: `?${params}` };
};

/** Link props that open a title over this page. An open person stays behind, on the Back step. */
export const titleLink = (here: Place, slug: string) => ({
  to: addressWith(here.search, { title: slug }, ['person', 'name']),
  state: { watchlistTitleEntry: true },
});

/** Link props that open a person over this page. The name goes with it until TMDB gives the id. */
export const personLink = (here: Place, name: string) => ({
  to: addressWith(here.search, { name }, ['person']),
  state: { ...(here.state as object | null), watchlistPersonEntry: true },
});

export function closePerson(here: Place, navigate: NavigateFunction) {
  if ((here.state as { watchlistPersonEntry?: boolean } | null)?.watchlistPersonEntry) navigate(-1);
  else navigate(addressWith(here.search, {}, ['person', 'name']), { replace: true, preventScrollReset: true });
}

// A click keeps its contextual actions (for example a specific calendar plan).
// Entering the URL without that opener uses the shared route's title inspector.
let localInspector: { slug: string; instance: string } | null = null;
export const hasLocalTitleInspector = (slug: string) => localInspector?.slug === slug;

function addressWithTitle(slug: string | null) {
  const params = new URLSearchParams(window.location.search);
  if (slug) params.set('title', slug);
  else params.delete('title');
  return { pathname: window.location.pathname, search: params.toString(), hash: window.location.hash };
}

const currentSlug = () => new URLSearchParams(window.location.search).get('title');

export function closeAddressTitle(slug: string, navigate: NavigateFunction) {
  if (currentSlug() !== slug) return;
  if (window.history.state?.usr?.watchlistTitleEntry) navigate(-1);
  else navigate(addressWithTitle(null), { replace: true, preventScrollReset: true });
}

export function useTitleInAddress(slug: string, instance: string, open: boolean, onClose: () => void) {
  const navigate = useNavigate();
  const handlers = useRef({ navigate, onClose });
  handlers.current = { navigate, onClose };
  useEffect(() => {
    if (!open) return;
    const previous = currentSlug();
    const entry = { slug, instance };
    localInspector = entry;
    if (previous !== slug) {
      handlers.current.navigate(addressWithTitle(slug), {
        replace: previous !== null,
        state: { ...window.history.state?.usr, watchlistTitleEntry: !previous || !!window.history.state?.usr?.watchlistTitleEntry },
        preventScrollReset: true,
      });
    }
    const pathname = window.location.pathname;
    const pop = () => {
      // Back from a person opened over this title leaves the title open.
      if (currentSlug() === slug) return;
      localInspector = null;
      handlers.current.onClose();
    };
    window.addEventListener('popstate', pop);
    return () => {
      window.removeEventListener('popstate', pop);
      if (localInspector !== entry) return;
      localInspector = null;
      // A replacement inspector can claim the URL during this same commit.
      queueMicrotask(() => {
        if (!localInspector && window.location.pathname === pathname) closeAddressTitle(slug, handlers.current.navigate);
      });
    };
  }, [slug, instance, open]);
}
