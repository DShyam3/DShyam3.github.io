import { useEffect, useRef, useState } from 'react';
import { DotMatrixText } from '@/components/dot-matrix/DotMatrixText';
import { Button } from '@/components/ui/button';
import { saveFile } from '@/lib/download';
import { backUpSite, type Progress, type SiteBackup } from './site-backup';
import { formatBytes } from './storage-usage';

const LAST = 'site-backup-last';
const lastSaved = () => { try { return localStorage.getItem(LAST); } catch { return null; } };
const day = (iso: string) => new Date(iso).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' });

/** One button that saves a copy of everything on the site as one file. */
export function Backup() {
  const [progress, setProgress] = useState<Progress>();
  const [made, setMade] = useState<SiteBackup>();
  const [failed, setFailed] = useState(false);
  const [last, setLast] = useState(lastSaved);
  const running = useRef<AbortController>();
  useEffect(() => () => running.current?.abort(), []);

  const start = async () => {
    const control = running.current = new AbortController();
    setFailed(false);
    setMade(undefined);
    setProgress({ done: 0, total: 0 });
    try {
      const backup = await backUpSite(control.signal, setProgress);
      if (control.signal.aborted) return;
      saveFile(backup.zip, backup.name);
      setMade(backup);
      if (!backup.missing.length) {
        const now = new Date().toISOString();
        try { localStorage.setItem(LAST, now); } catch { /* Only the date shown here is lost. */ }
        setLast(now);
      }
    } catch {
      if (!control.signal.aborted) setFailed(true);
    } finally {
      if (!control.signal.aborted) setProgress(undefined);
    }
  };

  return (
    <section aria-labelledby="dev-backup-heading" className="min-w-0 space-y-4 rounded-2xl bg-card shadow-card p-4 sm:p-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="min-w-0 space-y-2">
          <h2 id="dev-backup-heading" className="text-[1.4rem] leading-none"><DotMatrixText text="BACKUP" size="sm" /></h2>
          <p className="font-mono text-xs text-muted-foreground">{last ? `Last made on this device ${day(last)}` : 'None made on this device yet'}</p>
        </div>
        <Button className="min-h-11" disabled={Boolean(progress)} onClick={() => void start()}>
          {progress ? `Copying ${progress.total ? Math.floor((progress.done / progress.total) * 100) : 0}%` : 'Back up everything'}
        </Button>
      </div>
      <div role="status" className="space-y-2 text-sm empty:hidden">
        {progress && <p className="text-muted-foreground">Keep this page open.</p>}
        {failed && <p className="text-destructive">Nothing was saved. Check your connection and try again.</p>}
        {made && (
          <>
            <p>{made.rows.toLocaleString()} rows and {made.files.toLocaleString()} files, {formatBytes(made.zip.size)}. Check it is in your Files. Your finances are in it, so keep it private.</p>
            {made.missing.length > 0 && <p className="break-words text-destructive">Not complete: {made.missing.slice(0, 3).join(', ')}{made.missing.length > 3 ? ' and more, listed in its README' : ''}. Try again.</p>}
            <Button variant="outline" className="min-h-11" onClick={() => saveFile(made.zip, made.name)}>Save the file again</Button>
          </>
        )}
      </div>
    </section>
  );
}
