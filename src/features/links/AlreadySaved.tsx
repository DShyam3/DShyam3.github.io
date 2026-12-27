import { useQuery } from '@tanstack/react-query';
import { TriangleAlert } from 'lucide-react';
import { collectionQuery } from '@/collections/useCollection';
import type { CollectionConfig } from '@/collections/types';
import type { LinkRow } from './links';
import { savedAs } from './same-address';

/** Says an address is saved already. It does not stop a second one: one app can be on both iPhone and iPad. */
export function AlreadySaved({ config, address, editing, labelFor }: {
  config: CollectionConfig<LinkRow>;
  address: string;
  editing?: string;
  labelFor: (category: string) => string;
}) {
  const { data } = useQuery(collectionQuery(config));
  const saved = savedAs(address, data ?? [], editing);
  return (
    <p role="status" className="flex items-start gap-2 text-sm empty:sr-only">
      {saved && (
        <>
          <span className="flex h-5 shrink-0 items-center"><TriangleAlert aria-hidden="true" className="h-4 w-4 text-destructive" /></span>
          <span className="min-w-0 break-words">Already saved as {saved.name}, in {labelFor(saved.category)}.</span>
        </>
      )}
    </p>
  );
}
