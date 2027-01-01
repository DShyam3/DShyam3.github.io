import type { ReactNode } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { useAuth } from '@/contexts/AuthContext';
import { visibleLibraryFor } from '../library-state';
import { isSameTitle, type TitleRef } from '../title-ref';
import { titleLink, titleSlug } from '../useTitleInAddress';
import { useWatchlist } from '../useWatchlist';

/**
 * A library title's name that opens it. The link stretches over its nearest `relative` parent, so the whole
 * card or row is the target. A title this viewer cannot open stays plain words.
 */
export function TitleLink({ item, children }: { item: TitleRef; children: ReactNode }) {
  const location = useLocation();
  const { watchlist } = useWatchlist();
  const { isAdmin } = useAuth();
  if (!visibleLibraryFor(watchlist, isAdmin).some((row) => isSameTitle(row, item))) return <>{children}</>;
  return (
    <Link
      {...titleLink(location, titleSlug(item))}
      preventScrollReset
      className="after:absolute after:inset-0 after:rounded-[inherit] after:ring-inset after:ring-ring focus-visible:outline-none focus-visible:after:ring-2"
    >
      {children}
    </Link>
  );
}
