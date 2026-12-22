import { useEffect, useRef, useState } from 'react';

/** Files on their way here, and not to a file box of the page's own, which takes them itself. */
const carriesFiles = (e: DragEvent) =>
  (e.dataTransfer?.types.includes('Files') ?? false) && !(e.target instanceof Element && e.target.closest('input[type="file"]'));

/** Files dropped anywhere on the page, while it is ready for them. True while some are held over it. */
export function useFileDrop(onFiles: (files: File[]) => void, ready: () => boolean): boolean {
  const [over, setOver] = useState(false);
  const latest = useRef({ onFiles, ready });
  useEffect(() => { latest.current = { onFiles, ready }; });
  useEffect(() => {
    // Entering a child leaves its parent, so only the count of the two says whether the files are still here.
    let depth = 0;
    const enter = (e: DragEvent) => { if (carriesFiles(e)) { depth += 1; setOver(latest.current.ready()); } };
    const leave = (e: DragEvent) => { if (carriesFiles(e)) { depth = Math.max(0, depth - 1); if (depth === 0) setOver(false); } };
    // Without this the browser opens the file in place of the page.
    const hold = (e: DragEvent) => { if (carriesFiles(e)) e.preventDefault(); };
    const drop = (e: DragEvent) => {
      depth = 0;
      setOver(false);
      if (!carriesFiles(e)) return;
      e.preventDefault();
      if (latest.current.ready()) latest.current.onFiles([...e.dataTransfer!.files]);
    };
    window.addEventListener('dragenter', enter);
    window.addEventListener('dragleave', leave);
    window.addEventListener('dragover', hold);
    window.addEventListener('drop', drop);
    return () => {
      window.removeEventListener('dragenter', enter);
      window.removeEventListener('dragleave', leave);
      window.removeEventListener('dragover', hold);
      window.removeEventListener('drop', drop);
    };
  }, []);
  return over;
}
