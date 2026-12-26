import { supabase } from '@/integrations/supabase/client';
import { asTypedBlob, readFileSignature, type FileSignature } from '@/lib/file-signature';
import { isAnimated, stripMetadata } from '@/lib/images/strip-metadata';

const PHOTOS_BUCKET = 'photos';
const DOCUMENTS_BUCKET = 'documents';

// A failed original upload can reuse the preview while this file remains staged.
const galleryPreviews = new WeakMap<File, { id: string; ext: string }>();

const GALLERY_ORIGINAL = /\/photos\/gallery\/(webp|png)\/([a-f0-9-]{36})\.([a-z]+)$/;

export function photoPreviewUrl(source: string): string {
  return source.replace(GALLERY_ORIGINAL, '/photos/previews/$2.$1');
}

/** Camera formats have no transparency, so their display copy is a JPEG; the rest match the preview. */
const isOpaque = (originalExt: string) => originalExt === 'jpg' || originalExt === 'heic';
const displayExt = (previewExt: string, originalExt: string) => (isOpaque(originalExt) ? 'jpg' : previewExt);

/** The copy an opened photo shows. A GIF shows its original, which may move; a moving WebP or PNG has no copy, and the page falls back to it. */
export function photoDisplayUrl(source: string): string {
  return source.replace(GALLERY_ORIGINAL, (whole, previewExt: string, id: string, ext: string) =>
    ext === 'gif' ? whole : `/photos/display/${id}.${displayExt(previewExt, ext)}`);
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
    const { cleanImage, displayCopy } = await import('@/lib/images/raster');
    const { blob, ext } = await cleanImage(original, { keepBackground: true }).catch(error => {
      // Stored without copies, it would be blank for everyone outside Safari.
      if (signature.kind === 'heic') throw new Error('This browser cannot read HEIC photos. Add it from an iPhone or Safari, or save it as a JPEG first.');
      throw error;
    });
    const id = crypto.randomUUID();
    const moves = signature.kind === 'gif' || isAnimated(new Uint8Array(await published.slice(0, 65536).arrayBuffer()), signature.kind);
    if (keepOriginal && !moves) {
      const copy = await displayCopy(original, isOpaque(signature.ext));
      const { error } = await bucket.upload(`display/${id}.${displayExt(ext, signature.ext)}`, copy, options);
      if (error) throw error;
    }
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
