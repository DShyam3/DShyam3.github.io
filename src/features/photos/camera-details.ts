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

/** Keeps what `uploadPhoto` took off the published file. The photo is already stored, so a failure here only warns. */
export async function saveCameraDetails(file: File, imageUrl: string): Promise<void> {
  const { default: { parse } } = await import('exifr');
  const tags = await parse(file, { pick: ['Make', 'Model', 'DateTimeOriginal'], reviveValues: false }).catch(() => null);
  const details = cameraDetails(tags);
  if (!details.camera && !details.taken_at) return;
  const { error } = await supabase.from('photo_camera_details').insert({ image_url: imageUrl, ...details });
  if (!error) return;
  console.error('Camera details not saved:', error);
  toast.warning('The photo was uploaded, but its camera and date were not kept.');
}
