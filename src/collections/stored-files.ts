import type { SupabaseClient } from '@supabase/supabase-js';
import { supabase } from '@/integrations/supabase/client';
import { photoPreviewUrl } from '@/lib/storage';
import type { FieldType } from './types';

export const PHOTOS_BUCKET = 'photos';

const isPicture = (type: FieldType) => type === 'image' || type === 'file';
/** Fields that can hold a file's address: a picture's own, or one pasted into a link or a text. */
const canNameFile = (type: FieldType) => isPicture(type) || type === 'url' || type === 'textarea';

/** The columns of a collection that hold its pictures. */
export const pictureFields = (config: { fields: { name: string; type: FieldType }[] }): string[] =>
  config.fields.filter((field) => isPicture(field.type)).map((field) => field.name);

/** The files behind a stored address: the upload and its smaller copy. None for a picture kept elsewhere. */
export function storedPaths(url: string | null | undefined): string[] {
  const base = supabase.storage.from(PHOTOS_BUCKET).getPublicUrl('').data.publicUrl.replace(/\/*$/, '/');
  if (!url?.startsWith(base)) return [];
  return [...new Set([url, photoPreviewUrl(url)])].map((address) => decodeURI(address.slice(base.length).replace(/[?#].*$/, '')));
}

/**
 * Where the mid-size copy of a gallery photo is, if it has one (`photoDisplayUrl` in `lib/storage.ts`): a
 * JPEG, or the type of its preview. Asking storage to delete a file that is not there does nothing.
 */
export function displayPaths(url: string | null | undefined): string[] {
  const [, ext, id] = /^gallery\/(webp|png)\/([a-f0-9-]{36})\./.exec(storedPaths(url)[0] ?? '') ?? [];
  return id ? [`display/${id}.jpg`, `display/${id}.${ext}`] : [];
}

/** The pictures a record keeps in a table of their own. None when they cannot be read: files are left, not guessed at. */
export async function attachedPictures(config: { recordPictures?: { table: string; field: string; key: string } }, id: string): Promise<string[]> {
  const kept = config.recordPictures;
  if (!kept) return [];
  const { data, error } = await (supabase as unknown as SupabaseClient).from(kept.table).select(kept.field).eq(kept.key, id)
    .overrideTypes<Record<string, string>[], { merge: false }>();
  if (error) {
    console.error('Could not read the pictures of a deleted record:', error);
    return [];
  }
  return data.map((row) => row[kept.field]);
}

/** Whether any record of any list still names the file. Throws when a list cannot be read. */
async function stillNamed(id: string): Promise<boolean> {
  // Loaded here: the registry's own lists import the form, which imports this file.
  const { collections } = await import('./registry');
  const answers = await Promise.all(collections.map(async (config) => {
    const named = config.fields.filter((field) => canNameFile(field.type)).map((field) => `${field.name}.ilike.*${id}*`);
    const places = named.length ? [[config.table, named.join(',')]] : [];
    if (config.recordPictures) places.push([config.recordPictures.table, `${config.recordPictures.field}.ilike.*${id}*`]);
    for (const [table, filter] of places) {
      const { data, error } = await (supabase as unknown as SupabaseClient).from(table).select('id').or(filter).limit(1);
      if (error) throw error;
      if (data.length > 0) return true;
    }
    return false;
  }));
  return answers.includes(true);
}

/**
 * Deletes uploads their record has just let go of, unless another record names them. Never throws: the
 * record is already saved, and a file left behind shows in Dev's file review.
 */
export async function removeUnusedFiles(urls: (string | null | undefined)[]): Promise<void> {
  for (const url of urls) {
    try {
      const paths = storedPaths(url);
      if (!paths.length) continue;
      const id = paths[0].split('/').pop()!.replace(/\.[^.]*$/, '');
      // Uploads are named by a random id. Any other name was not given by a form, and cannot be looked for safely.
      if (!/^[0-9a-f-]{36}$/.test(id) || await stillNamed(id)) continue;
      const display = displayPaths(url);
      const { error } = await supabase.storage.from(PHOTOS_BUCKET).remove([...paths, ...display]);
      if (error) throw error;
      // A gallery photo's camera and date are saved at upload; with no record ever saved, no trigger clears them.
      if (display.length) {
        const { error: kept } = await supabase.from('photo_camera_details').delete().eq('image_url', url!);
        if (kept) throw kept;
      }
    } catch (error) {
      console.error('Could not delete an unused picture:', error);
    }
  }
}
