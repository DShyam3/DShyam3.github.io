import { queryOptions, useQuery } from '@tanstack/react-query';
import { useAuth } from '@/contexts/AuthContext';
import { supabase } from '@/integrations/supabase/client';
import { asTypedBlob, readFileSignature } from '@/lib/file-signature';

/**
 * Route C: the index of logos cached in our own storage.
 *
 * The browser never asks a logo host for anything. The merchant-logo-cache
 * function fetches a mark once, server-side, and puts it in the
 * `merchant-logos` bucket; this reads the index of what landed there and hands
 * back public URLs on our own origin.
 *
 * Reading the index is admin-only: its slugs are the brands the owner pays, so
 * it is spend history, not public data. Stored in React Query (in-memory only,
 * never persisted to IndexedDB) so sign-out clears it automatically and bank
 * syncs can invalidate it without a page reload.
 */

export type LogoIndex = ReadonlyMap<string, string>;

const EMPTY: LogoIndex = new Map();

export const MERCHANT_LOGOS_QUERY_KEY = ['finance', 'merchant-logos'] as const;

export const merchantLogosQuery = queryOptions<LogoIndex>({
  queryKey: MERCHANT_LOGOS_QUERY_KEY,
  staleTime: 30 * 60_000,
  queryFn: async () => {
    const { data, error } = await supabase
      .from('finance_merchant_logos')
      .select('slug, storage_path')
      .not('storage_path', 'is', null);

    // Rows fall back to initials either way, but Review must not read a failed
    // load as every shop having a logo.
    if (error) throw error;

    return new Map(
      data.map(row => [
        row.slug,
        supabase.storage.from('merchant-logos').getPublicUrl(row.storage_path!).data.publicUrl,
      ]),
    );
  },
});

/** The logo index and whether it has loaded. */
export const useMerchantLogoIndex = () => {
  const { isAdmin } = useAuth();
  return useQuery({ ...merchantLogosQuery, enabled: isAdmin });
};

/** Cached merchant logos by canonical slug. Empty until the index arrives. */
export const useMerchantLogos = (): LogoIndex => useMerchantLogoIndex().data ?? EMPTY;

const BUCKET = 'merchant-logos';
/** The bucket's own limit. */
const MAX_STORED = 262_144;
/** Where the owner's own pictures go: a random name each, since the bucket is public and a shop's name is spend history. */
const OWN_FOLDER = 'own/';
/** Marks the owner's rows, so merchant-logo-cache leaves them alone. Its copy of this word must match. */
const OWN_SOURCE = 'owner';

/** Keys of the logos the owner added, by name. */
export const ownLogoKeys = (logos: LogoIndex): string[] =>
  [...logos].filter(([, url]) => url.includes(`/${BUCKET}/${OWN_FOLDER}`)).map(([key]) => key).sort();

/** Saves the owner's picture for a shop (`logoKey`), made small and stripped of photo details first. */
export async function addOwnLogo(key: string, file: File): Promise<void> {
  if (file.size > 10 * 1024 * 1024) throw new Error('Choose a picture smaller than 10 MB.');
  const signature = await readFileSignature(file, ['png', 'jpeg', 'webp', 'gif', 'heic']);
  if (!signature) throw new Error('Choose a PNG, JPEG, WebP, GIF or HEIC picture.');
  const { cleanImage } = await import('@/lib/images/raster');
  const { blob, ext } = await cleanImage(asTypedBlob(file, signature), { keepBackground: true })
    .catch(() => { throw new Error('This browser could not open that picture. Try a PNG or JPEG.'); });
  if (blob.size > MAX_STORED) throw new Error('That picture is too detailed to save. Try a smaller one.');
  const pathNow = () => supabase.from('finance_merchant_logos').select('storage_path').eq('slug', key).maybeSingle();
  const before = await pathNow();
  if (before.error) throw new Error('The logo did not save. Try again.');
  const path = `${OWN_FOLDER}${crypto.randomUUID()}.${ext}`;
  const { error } = await supabase.storage.from(BUCKET).upload(path, blob, { cacheControl: '31536000', upsert: false });
  if (error) throw new Error('The picture did not upload. Try again.');
  const saved = await supabase.from('finance_merchant_logos')
    .upsert({ slug: key, storage_path: path, source_domain: OWN_SOURCE, resolved_at: new Date().toISOString() }, { onConflict: 'slug' });
  if (!saved.error) {
    if (before.data?.storage_path) await supabase.storage.from(BUCKET).remove([before.data.storage_path]);
    return;
  }
  // The save may have landed with only its answer lost: the file goes only once the row is seen without it.
  const after = await pathNow();
  if (!after.error && after.data?.storage_path !== path) await supabase.storage.from(BUCKET).remove([path]);
  throw new Error('The logo did not save. Try again.');
}

/** Takes away a logo the owner added. The file goes first: its row is all that says where it is. */
export async function removeOwnLogo(key: string): Promise<void> {
  const failed = new Error('The logo was not removed. Try again.');
  const { data, error } = await supabase.from('finance_merchant_logos')
    .select('storage_path').eq('slug', key).eq('source_domain', OWN_SOURCE).maybeSingle();
  if (error) throw failed;
  if (data?.storage_path && (await supabase.storage.from(BUCKET).remove([data.storage_path])).error) throw failed;
  if ((await supabase.from('finance_merchant_logos').delete().eq('slug', key).eq('source_domain', OWN_SOURCE)).error) throw failed;
}
