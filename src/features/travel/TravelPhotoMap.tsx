import { useEffect, useRef, useState } from 'react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Dialog, DialogContent, DialogDescription, DialogTitle } from '@/components/ui/dialog';
import { readPhotoLocations, type PhotoPoint } from './photo-locations';

export function TravelPhotoMap({ points, onChange, close }: { close: () => void; points: PhotoPoint[]; onChange: (points: PhotoPoint[]) => void }) {
  const scan = useRef<AbortController | null>(null);
  const [progress, setProgress] = useState('');
  const [error, setError] = useState(false);
  const [skipped, setSkipped] = useState(0);
  useEffect(() => () => scan.current?.abort(), []);

  async function load(files: File[]) {
    if (!files.length) return;
    scan.current?.abort();
    const controller = new AbortController();
    scan.current = controller;
    setError(false);
    const report = (count: number) => setProgress(`Reading ${count} of ${files.length}…`);
    report(0);
    try {
      const next = await readPhotoLocations(files, controller.signal, report);
      if (controller.signal.aborted) return;
      setSkipped(files.length - next.length);
      onChange(next);
    } catch {
      if (!controller.signal.aborted) setError(true);
    } finally {
      if (!controller.signal.aborted) setProgress('');
    }
  }

  return <Dialog open onOpenChange={open => { if (!open && !progress) close(); }}>
    <DialogContent>
      <DialogTitle>Photo heatmap</DialogTitle>
      <DialogDescription>Brighter areas show where you took more photos. Choose JPEG, HEIC or PNG files with location data.</DialogDescription>
      <label className="block space-y-2">
        <span className="sr-only">Choose local photos</span>
        <Input type="file" name="local-photos" accept="image/jpeg,image/heic,image/heif,image/png" multiple disabled={!!progress}
          onChange={event => {
            const files = Array.from(event.currentTarget.files ?? []);
            event.currentTarget.value = '';
            void load(files);
          }} />
      </label>
      <p className="text-xs text-muted-foreground">Only GPS locations stay on this map until you clear it or leave Travel. Photos stay on your device. Choosing a new batch replaces the previous one.</p>
      <div role="status" className="text-xs">
        {progress || (points.length + skipped > 0 && <p>{points.length} mapped{skipped > 0 && ` · ${skipped} without readable GPS`}</p>)}
        {error && <p className="text-destructive">Could not start the photo reader. Try again.</p>}
      </div>
      {(progress || points.length + skipped > 0) && <Button type="button" variant="outline" size="sm" onClick={() => {
        scan.current?.abort();
        setProgress('');
        setError(false);
        setSkipped(0);
        if (!progress) onChange([]);
      }}>{progress ? 'Cancel scan' : 'Clear heatmap'}</Button>}
      <Button disabled={!!progress} onClick={close}>Back to map</Button>
    </DialogContent>
  </Dialog>;
}
