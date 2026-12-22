import { useEffect } from 'react';
import { useSearchParams } from 'react-router-dom';

/** Opens a page's own form when the Add button sent someone here for it (`?add=1`). */
export function useAskedToAdd(open: () => void) {
  const [params, setParams] = useSearchParams();
  const asked = params.has('add');
  useEffect(() => {
    if (!asked) return;
    open();
    setParams(now => { now.delete('add'); return now; }, { replace: true });
    // `open` is a new function on every render; the address is what asks.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [asked]);
}
