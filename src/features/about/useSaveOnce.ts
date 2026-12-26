import { useEffect, useRef, useState } from 'react';

/**
 * One save per opening of a form: a second press does nothing, even while the
 * form closes. A save that failed (its toast is the caller's) can be tried again.
 */
export function useSaveOnce(open: boolean, save: () => Promise<void>) {
  const busy = useRef(false);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!open) return;
    busy.current = false;
    setSaving(false);
  }, [open]);

  const saveOnce = async () => {
    if (busy.current) return;
    busy.current = true;
    setSaving(true);
    try {
      await save();
    } catch {
      busy.current = false;
      setSaving(false);
    }
  };

  return [saving, saveOnce] as const;
}
