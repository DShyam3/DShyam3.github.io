import { supabase } from '@/integrations/supabase/client';

const files = () => supabase.storage.from('calendar-feeds');
const bodyOf = (text: string) => new Blob([text], { type: 'text/calendar' });
/** Calendar apps ask a few times a day; a replaced or stopped file must not live on in a cache. */
const CACHE = { cacheControl: '60' };

interface FeedFile { id: string; path: string }

/** One at a time, so a refresh cannot land inside a stop, nor an older one after a newer. */
let last: Promise<unknown> = Promise.resolve();
const inTurn = <T,>(work: () => Promise<T>): Promise<T> => {
  const next = last.then(work, work);
  last = next;
  return next;
};

/** A profile's files, newest first. More than one only where an old one could not be removed. */
async function feedFiles(profileId: string): Promise<FeedFile[]> {
  const { data, error } = await files().list(profileId, { sortBy: { column: 'created_at', order: 'desc' } });
  if (error) throw error;
  return data.filter(file => file.name.endsWith('.ics')).map(file => ({ id: file.id!, path: `${profileId}/${file.name}` }));
}

async function removeFeeds(paths: string[]): Promise<void> {
  if (paths.length === 0) return;
  const { data, error } = await files().remove(paths);
  if (error) throw error;
  if (data.length !== paths.length) throw new Error('Some calendar links are still there');
}

export const listFeeds = async (profileId: string): Promise<string[]> => (await feedFiles(profileId)).map(file => file.path);

/** Puts the calendar at a new secret address, and takes the old ones away. */
export const startFeed = (profileId: string, text: string): Promise<void> => inTurn(async () => {
  const old = await listFeeds(profileId);
  const { error } = await files().upload(`${profileId}/${crypto.randomUUID()}.ics`, bodyOf(text), CACHE);
  if (error) throw error;
  await removeFeeds(old);
});

/** Takes away whatever is there now, not only what this page had seen. */
export const stopFeeds = (profileId: string): Promise<void> => inTurn(async () => removeFeeds(await listFeeds(profileId)));

/**
 * Storage makes a missing file again on `update`, so a link stopped or replaced on another device could come back from
 * this one. It looks first, and a file that is not the same one afterwards was stopped in between, so it goes again.
 */
export const refreshFeed = (profileId: string, path: string, text: string): Promise<void> => inTurn(async () => {
  const [now] = await feedFiles(profileId);
  if (now?.path !== path) throw new Error('This calendar link has been replaced');
  const { error } = await files().update(path, bodyOf(text), CACHE);
  if (error) throw error;
  const after = (await feedFiles(profileId)).find(file => file.path === path);
  if (after && after.id !== now.id) {
    await removeFeeds([path]);
    throw new Error('This calendar link has been stopped');
  }
});

export const feedAddress = (path: string): string => files().getPublicUrl(path).data.publicUrl;
