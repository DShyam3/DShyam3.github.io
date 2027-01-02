import { useQuery } from '@tanstack/react-query';
import { DetailSection } from '@/components/cards/CardDetailDialog';
import { useAuth } from '@/contexts/AuthContext';
import { supabase } from '@/integrations/supabase/client';
import { lensLabel, settingsLine } from './camera-details';

// Visitors are refused the date taken, so only the owner asks for it.
const SHOWN = 'camera, lens, aperture, shutter_seconds, iso';

/** The camera under an opened photo. Nothing at all while it loads, on an error or with no row. */
export function CameraDetails({ imageUrl }: { imageUrl: string }) {
  const { isAdmin, isAuthLoading } = useAuth();
  const { data } = useQuery({
    queryKey: ['photo_camera_details', imageUrl, isAdmin],
    enabled: !isAuthLoading,
    queryFn: async () => {
      const { data, error } = await supabase.from('photo_camera_details')
        // Typed as the owner's read; for a visitor `taken_at` is simply absent.
        .select((isAdmin ? `${SHOWN}, taken_at` : SHOWN) as `${typeof SHOWN}, taken_at`)
        .eq('image_url', imageUrl)
        .maybeSingle();
      if (error) throw error;
      return data;
    },
  });
  if (!data) return null;
  const lens = lensLabel(data.lens, data.camera);
  const settings = settingsLine(data);
  // The date only: the camera's clock has no time zone, so its day is read as written.
  const taken = data.taken_at
    ? new Date(`${data.taken_at.slice(0, 10)}T00:00`).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' })
    : '';
  if (!data.camera && !lens && !settings && !taken) return null;
  return (
    <DetailSection label="Camera" className="[overflow-wrap:anywhere]">
      {data.camera && <p>{data.camera}</p>}
      {lens && <p>{lens}</p>}
      {settings && <p className="tabular-nums">{settings}</p>}
      {taken && <p className="text-xs text-muted-foreground">{taken}</p>}
    </DetailSection>
  );
}
