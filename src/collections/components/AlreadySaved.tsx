import { useQuery } from '@tanstack/react-query';
import { TriangleAlert } from '@/components/ui/icons';
import { collectionQuery } from '../useCollection';
import { savedAs } from '../same-address';
import type { CollectionConfig, CollectionRow } from '../types';

interface AlreadySavedProps<T extends CollectionRow> {
  config: CollectionConfig<T>;
  address: string;
  editing?: string;
  /** What a saved row is called and opened by; `where` is its category, when that tells two apart. */
  describe: (row: T) => { url: string | null; name: string; where?: string };
}

/** Says an address is saved already. It does not stop a second one: one app can be on both iPhone and iPad. */
export function AlreadySaved<T extends CollectionRow>({ config, address, editing, describe }: AlreadySavedProps<T>) {
  const { data } = useQuery(collectionQuery(config));
  const saved = savedAs(address, (data ?? []).map((row) => ({ id: row.id, ...describe(row) })), editing);
  return (
    <p role="status" className="flex items-start gap-2 text-sm empty:sr-only">
      {saved && (
        <>
          <span className="flex h-5 shrink-0 items-center"><TriangleAlert aria-hidden="true" className="h-4 w-4 text-destructive" /></span>
          <span className="min-w-0 break-words">Already saved as {saved.name}{saved.where && `, in ${saved.where}`}.</span>
        </>
      )}
    </p>
  );
}
