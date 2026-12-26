import { supabase } from '@/integrations/supabase/client';
import { asTypedBlob, readFileSignature, type FileSignature } from '@/lib/file-signature';
import { stripMetadata } from '@/lib/images/strip-metadata';

const PHOTOS_BUCKET = 'photos';
const DOCUMENTS_BUCKET = 'documents';

// A failed original upload can reuse the preview while this file remains staged.
const galleryPreviews = new WeakMap<File, { id: string; ext: string }>();

export function photoPreviewUrl(source: string): string {
  return source.replace(/\/photos\/gallery\/(webp|png)\/([a-f0-9-]{36})\.[a-z]+$/, '/photos/previews/$2.$1');
}

/** The same picture with its place, date and device taken out (`strip-metadata.ts`). */
async function withoutDetails(file: File, signature: FileSignature): Promise<Blob> {
  const { default: { orientation } } = await import('exifr');
  const turned = signature.kind === 'jpeg' ? await orientation(file).catch(() => undefined) : undefined;
  return new Blob([stripMetadata(new Uint8Array(await file.arrayBuffer()), signature.kind, turned)], { type: signature.mime });
}

export async function uploadPhoto(file: File, keepOriginal = false): Promise<string> {
  if (file.size > 50 * 1024 * 1024) throw new Error('Choose an image smaller than 50 MB.');
  const signature = await readFileSignature(file, ['jpeg', 'png', 'gif', 'webp', 'heic']);
  if (!signature) throw new Error('That file is not a JPEG, PNG, GIF, WebP or HEIC image.');
  const original = asTypedBlob(file, signature);
  // A cover is redrawn below, which leaves its camera details behind. A gallery original is stored whole.
  const published = keepOriginal ? await withoutDetails(file, signature) : original;
  const bucket = supabase.storage.from(PHOTOS_BUCKET);
  const options = { cacheControl: '31536000', upsert: false };
  let preview = keepOriginal ? galleryPreviews.get(file) : undefined;
  if (!preview) {
    const { cleanImage } = await import('@/lib/images/raster');
    const cleaned = await cleanImage(original, { keepBackground: true }).catch(error => {
      // A browser without a HEIC decoder can still archive a verified original.
      if (keepOriginal && signature.ext === 'heic') return null;
      throw error;
    });
    if (!cleaned) {
      const path = crypto.randomUUID() + '.' + signature.ext;
      const { error } = await bucket.upload(path, published, options);
      if (error) throw error;
      return bucket.getPublicUrl(path).data.publicUrl;
    }
    const { blob, ext } = cleaned;
    const id = crypto.randomUUID();
    const path = `${keepOriginal ? 'previews/' : ''}${id}.${ext}`;
    const { error } = await bucket.upload(path, blob, options);
    if (error) throw error;
    if (!keepOriginal) return bucket.getPublicUrl(path).data.publicUrl;
    preview = { id, ext };
    galleryPreviews.set(file, preview);
  }

  // Photos alone offers downloads. Its original URL also identifies the grid preview.
  const path = `gallery/${preview.ext}/${preview.id}.${signature.ext}`;
  const { error } = await bucket.upload(path, published, options);
  if (error) throw error;
  galleryPreviews.delete(file);
  return bucket.getPublicUrl(path).data.publicUrl;
}

/**
 * Upload a document (like a CV) to Supabase Storage and return the public URL.
 * Overwrites if the file already exists (useful for keeping the same CV URL).
 */
export async function uploadDocument(file: File, fileName: string = 'cv.pdf'): Promise<string> {
  const signature = await readFileSignature(file, ['pdf']);
  if (!signature) throw new Error('That file is not a PDF.');

  const { error } = await supabase.storage
    .from(DOCUMENTS_BUCKET)
    .upload(fileName, asTypedBlob(file, signature), {
      cacheControl: '3600',
      upsert: true,
    });

  if (error) throw error;

  const { data: urlData } = supabase.storage
    .from(DOCUMENTS_BUCKET)
    .getPublicUrl(fileName);

  // Add a cache buster so the browser fetches the new CV if upserted
  return `${urlData.publicUrl}?t=${Date.now()}`;
}
