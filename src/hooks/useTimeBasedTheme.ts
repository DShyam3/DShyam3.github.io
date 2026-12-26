import { useEffect, useRef } from 'react';
import { useTheme } from 'next-themes';
import { readStored, store } from '@/lib/browser-storage';

/**
 * Automatically sets the theme based on time of day, following the sun cycle.
 *
 * Schedule:
 *   - Light mode: 7:00 AM → 7:00 PM (daytime)
 *   - Dark mode:  7:00 PM → 7:00 AM (nighttime)
 *
 * Behaviour:
 *   - On first visit (no stored preference), sets theme based on current time.
 *   - If the user manually toggles the theme, their choice is respected for
 *     the rest of that tab's session (sessionStorage).
 *   - The theme itself is shared by every tab, so the time of the choice is
 *     too (localStorage): another tab, open or new, follows it rather than
 *     undoing it. Only until the next 7 o'clock, so that a later visit goes
 *     by the time of day again.
 *   - Re-checks every minute so if the user leaves the tab open across the
 *     transition boundary, it switches automatically.
 */

const SUNRISE_HOUR = 7; // 7 AM
const SUNSET_HOUR = 19; // 7 PM
const MANUAL_OVERRIDE_KEY = 'theme-manual-override';
const CHOSEN_AT_KEY = 'theme-chosen-at';

function getTimeBasedTheme(): 'light' | 'dark' {
  const hour = new Date().getHours();
  return hour >= SUNRISE_HOUR && hour < SUNSET_HOUR ? 'light' : 'dark';
}

/** Whether the choice was made in the day or night that `now` is in. */
export function chosenThisPeriod(chosenAt: number, now: Date): boolean {
  const start = new Date(now);
  const hour = now.getHours();
  if (hour < SUNRISE_HOUR) start.setDate(start.getDate() - 1);
  start.setHours(hour >= SUNRISE_HOUR && hour < SUNSET_HOUR ? SUNRISE_HOUR : SUNSET_HOUR, 0, 0, 0);
  return chosenAt >= start.getTime() && chosenAt <= now.getTime();
}

/** Whether a choice made here, or in another tab since the last 7 o'clock, stands. */
function chosenByHand(): boolean {
  if (readStored('sessionStorage', MANUAL_OVERRIDE_KEY)) return true;
  if (!chosenThisPeriod(Number(readStored('localStorage', CHOSEN_AT_KEY)), new Date())) return false;
  // Taken over for the rest of this tab's session too, or the tabs would part at the next 7 o'clock.
  store('sessionStorage', MANUAL_OVERRIDE_KEY, 'true');
  return true;
}

export function useTimeBasedTheme() {
  const { theme, setTheme } = useTheme();
  const hasInitialised = useRef(false);

  // On mount: set theme based on time unless one was chosen by hand
  useEffect(() => {
    if (hasInitialised.current) return;
    hasInitialised.current = true;

    if (!chosenByHand()) setTheme(getTimeBasedTheme());
  }, [setTheme]);

  // Periodic check: re-evaluate every 60 seconds in case the boundary is crossed
  useEffect(() => {
    const interval = setInterval(() => {
      if (chosenByHand()) return;
      const timeTheme = getTimeBasedTheme();
      if (theme !== timeTheme) setTheme(timeTheme);
    }, 60_000); // check every minute

    return () => clearInterval(interval);
  }, [theme, setTheme]);
}

/**
 * Call this when the user manually toggles the theme so their preference
 * is respected, here and in other tabs.
 */
export function markManualOverride() {
  store('sessionStorage', MANUAL_OVERRIDE_KEY, 'true');
  store('localStorage', CHOSEN_AT_KEY, String(Date.now()));
}
