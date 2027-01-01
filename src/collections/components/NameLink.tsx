import type { ReactNode } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Link } from 'react-router-dom';
import { startAfresh } from '@/hooks/useScrollPlace';
import { filterAddress, isShared } from '../record-filter';
import type { CollectionConfig, CollectionRow } from '../types';
import { collectionQuery } from '../useCollection';

interface NameLinkProps<T extends CollectionRow> {
  config: CollectionConfig<T>;
  /** The opened record, which does not count as company. */
  id: string;
  /** The facet's key, or the searched column the word comes from. */
  from: string;
  value: string;
  /** The words shown, where they are not the value itself. */
  children?: ReactNode;
}

/** A name in an opened record: a link to the list of what shares it, plain text when nothing else does. */
export function NameLink<T extends CollectionRow>({ config, id, from, value, children = value }: NameLinkProps<T>) {
  const { data } = useQuery(collectionQuery<T>(config));
  const to = filterAddress(config, from, value);
  if (!to || !isShared(config, data ?? [], id, from, value)) return <>{children}</>;
  return <QuietLink to={to} path={config.path}>{children}</QuietLink>;
}

/** The link an opened record's names are drawn as. `path` is the list it leads to. */
export function QuietLink({ to, path, children }: { to: string; path: string; children: ReactNode }) {
  return (
    <Link
      to={to}
      onClick={(event) => {
        startAfresh(path, window.location.pathname, event);
        // The record goes, and this link with it. A page opened in another tab leaves the focus here.
        window.setTimeout(() => {
          if (document.activeElement === document.body) document.getElementById('content')?.focus({ preventScroll: true });
        }, 100);
      }}
      className="ui-hit-area rounded underline decoration-border underline-offset-4 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring [@media(hover:hover)_and_(pointer:fine)]:hover:decoration-current"
    >
      {children}
    </Link>
  );
}
