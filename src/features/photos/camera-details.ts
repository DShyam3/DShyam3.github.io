import { toast } from 'sonner';
import { supabase } from '@/integrations/supabase/client';

/** The only tags read from a file. Never the place. */
export const PICK = ['Make', 'Model', 'DateTimeOriginal', 'LensModel', 'FNumber', 'ExposureTime', 'ISO'];
type Tags = { Make?: unknown; Model?: unknown; DateTimeOriginal?: unknown; LensModel?: unknown; FNumber?: unknown; ExposureTime?: unknown; ISO?: unknown };

const text = (value: unknown) => (typeof value === 'string' ? value.replace(/\0/g, '').trim() : '');
// A file can say anything; what is outside the range is dropped, not saved. NaN fails both tests.
const within = (value: unknown, min: number, max: number) => {
  const first: unknown = Array.isArray(value) ? value[0] : value; // ISO is sometimes written twice
  return typeof first === 'number' && first >= min && first <= max ? first : null;
};

/** What is kept of a file: camera, lens and settings, and when by the camera's own clock. */
export function cameraDetails(tags: Tags | null | undefined) {
  const [make, model, lens] = [tags?.Make, tags?.Model, tags?.LensModel].map(text);
  // Some makers repeat their name in the model.
  const camera = model.toLowerCase().startsWith(make.toLowerCase()) ? model || make : `${make} ${model}`.trim();
  const date = /^(\d{4}):(\d{2}):(\d{2}) (\d{2}:\d{2}:\d{2})/.exec(String(tags?.DateTimeOriginal ?? ''));
  const real = date && !Number.isNaN(Date.parse(`${date[1]}-${date[2]}-${date[3]}T${date[4]}Z`));
  const iso = within(tags?.ISO, 1, 10_000_000);
  return {
    camera: camera && camera.length <= 200 ? camera : null,
    lens: lens && lens.length <= 200 ? lens : null,
    aperture: within(tags?.FNumber, 0.5, 128),
    shutter_seconds: within(tags?.ExposureTime, 0.000001, 86_400),
    iso: iso === null ? null : Math.round(iso),
    taken_at: real ? `${date[1]}-${date[2]}-${date[3]}T${date[4]}` : null,
  };
}

/** The lens without the camera's name in front, as phones write it. Empty if that is all it says. */
export function lensLabel(lens: string | null | undefined, camera: string | null | undefined): string {
  if (!lens) return '';
  if (!camera) return lens;
  const lower = lens.toLowerCase();
  // The saved camera is the maker and the model; a phone's lens starts with the model alone.
  for (const name of [camera, camera.slice(camera.indexOf(' ') + 1)]) {
    if (lower === name.toLowerCase()) return '';
    if (lower.startsWith(`${name.toLowerCase()} `)) return lens.slice(name.length).trim();
  }
  return lens;
}

/** Aperture, shutter and ISO as one line; whatever is missing is left out. */
export function settingsLine({ aperture, shutter_seconds: shutter, iso }: { aperture?: number | null; shutter_seconds?: number | null; iso?: number | null }): string {
  return [
    aperture ? `f/${Number(aperture.toFixed(1))}` : '',
    // From 0.4 s a fraction would be too far out: 0.4 is not 1/3.
    shutter ? `${shutter < 0.4 ? `1/${Math.round(1 / shutter)}` : Number(shutter.toFixed(1))} s` : '',
    iso ? `ISO ${iso}` : '',
  ].filter(Boolean).join(' · ');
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
    const details = cameraDetails(await parse(bytes, { pick: PICK, reviveValues: false }));
    if (Object.values(details).every(value => value === null)) return;
    ({ error } = await supabase.from('photo_camera_details').insert({ image_url: imageUrl, ...details }));
  } catch (unreadable) {
    // exifr reads neither format, and cameras write neither.
    if (/\.(gif|webp)$/.test(imageUrl)) return;
    error = unreadable;
  }
  if (!error) return;
  console.error('Camera details not saved:', error);
  toast.warning('The photo was uploaded, but its camera details were not kept.');
}
