import { useEffect, type RefObject } from 'react';

/** When the thing in use leaves the page by its own press, the focus goes to the page rather than nowhere. */
export function useFocusPageAfter(inUse: RefObject<boolean>) {
  useEffect(() => () => {
    // eslint-disable-next-line react-hooks/exhaustive-deps -- read on leaving, on purpose
    if (!inUse.current) return;
    // After whatever was open has closed and tried to give the focus back.
    window.setTimeout(() => {
      if (!document.activeElement || document.activeElement === document.body) document.getElementById('content')?.focus({ preventScroll: true });
    }, 50);
  }, [inUse]);
}
