import { toast } from 'sonner';
import { supabase } from '@/integrations/supabase/client';

type Tags = { Make?: unknown; Model?: unknown; DateTimeOriginal?: unknown };

/** The two details kept, privately: which camera, and when by its own clock. Never where. */
export function cameraDetails(tags: Tags | null | undefined): { camera: string | null; taken_at: string | null } {
  const [make, model] = [tags?.Make, tags?.Model].map(value => (typeof value === 'string' ? value.replace(/\0/g, '').trim() : ''));
  // Some makers repeat their name in the model.
  const camera = model.toLowerCase().startsWith(make.toLowerCase()) ? model || make : `${make} ${model}`.trim();
  const date = /^(\d{4}):(\d{2}):(\d{2}) (\d{2}:\d{2}:\d{2})/.exec(String(tags?.DateTimeOriginal ?? ''));
  const real = date && !Number.isNaN(Date.parse(`${date[1]}-${date[2]}-${date[3]}T${date[4]}Z`));
  return { camera: camera || null, taken_at: real ? `${date[1]}-${date[2]}-${date[3]}T${date[4]}` : null };
}

/**
 * exifr refuses a HEIC whose opening box is over 50 bytes, and newer phones list
 * enough formats there to pass that. Shortens the box, filling the gap with an
 * empty one so that nothing after it moves.
 */
export function readableHeic(bytes: Uint8Array): Uint8Array {
  const size = new DataView(bytes.buffer, bytes.byteOffset).getUint32(0);
  if (size <= 50 || size > bytes.length || String.fromCharCode(...bytes.subarray(4, 8)) !== 'ftyp') return bytes;
  const out = new Uint8Array(bytes);
  const data = new DataView(out.buffer);
  data.setUint32(0, 24);
  data.setUint32(24, size - 24);
  out.set([0x66, 0x72, 0x65, 0x65], 28); // "free"
  // exifr looks for this among the formats that are left.
  out.set([0x68, 0x65, 0x69, 0x63], 16); // "heic"
  return out;
}

/** Keeps what `uploadPhoto` took off the published file. The photo is already stored, so a failure here only warns. */
export async function saveCameraDetails(file: File, imageUrl: string): Promise<void> {
  const { default: { parse } } = await import('exifr');
  const bytes = readableHeic(new Uint8Array(await file.arrayBuffer()));
  let error: unknown;
  try {
    const details = cameraDetails(await parse(bytes, { pick: ['Make', 'Model', 'DateTimeOriginal'], reviveValues: false }));
    if (!details.camera && !details.taken_at) return;
    ({ error } = await supabase.from('photo_camera_details').insert({ image_url: imageUrl, ...details }));
  } catch (unreadable) {
    // exifr reads neither format, and cameras write neither.
    if (/\.(gif|webp)$/.test(imageUrl)) return;
    error = unreadable;
  }
  if (!error) return;
  console.error('Camera details not saved:', error);
  toast.warning('The photo was uploaded, but its camera and date were not kept.');
}
