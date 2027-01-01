import type { ReactNode } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Link } from 'react-router-dom';
import { filterAddress, rowsAt } from '../record-filter';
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
  if (!to || !rowsAt(config, data ?? [], to).some((row) => row.id !== id)) return <>{children}</>;
  return (
    <Link
      to={to}
      className="ui-hit-area rounded underline decoration-border underline-offset-4 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring [@media(hover:hover)_and_(pointer:fine)]:hover:decoration-current"
    >
      {children}
    </Link>
  );
}
