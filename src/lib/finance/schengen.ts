import { epochDay, isoOfEpochDay } from './dates';
import { travelDays } from './travel-days';

// https://www.gov.uk/travel-to-eu-schengen-area
export const schengenCodes: ReadonlySet<string> = new Set(
  'AT BE BG CH CZ DE DK EE ES FI FR GR HR HU IS IT LI LT LU LV MT NL NO PL PT RO SE SI SK'.split(' '),
);
// The atlas's Europe region (public/countries.json), excluding the home country, GB.
const europeCodes = new Set([...schengenCodes, ...'AD AL AX BA BY CY FO GG GI IE IM JE MC MD ME MK RS RU SJ SM UA VA XK'.split(' ')]);

type Stay = { country_code: string; start_date: string | null; end_date: string | null };

/** Confirmed visits only. Exclusions are indices of stays exempt from the short-stay rule. */
export function staySummary(visits: readonly Stay[], today: string, duration: number, excluded?: ReadonlySet<number>) {
  const now = epochDay(today);
  if (now === undefined) throw new RangeError('Expected a valid calendar date for today.');
  const european = visits.filter(v => europeCodes.has(v.country_code)).map(v => ({ ...v, status: 'completed' }));
  const europe = travelDays(european, today).away;
  const days = new Set<number>();
  let undated = 0;
  visits.forEach((visit, index) => {
    if (!schengenCodes.has(visit.country_code) || excluded?.has(index)) return;
    const start = epochDay(visit.start_date ?? '');
    const end = epochDay(visit.end_date ?? '');
    if (start !== undefined && start > now) return;
    if (start === undefined || end === undefined || end < start) {
      undated++;
      return;
    }
    for (let day = Math.max(start, now - 179); day <= Math.min(end, now); day++) days.add(day);
  });

  const used = days.size;
  const overLimit = used > 90;
  let earliest: string | null = null;
  if (!overLimit && !undated && Number.isInteger(duration) && duration >= 1 && duration <= 90) {
    // During a continuous stay each day adds one and drops at most one.
    // The last day's window is therefore the strictest. Count a shared arrival date once.
    for (let start = now; start <= now + 180; start++) {
      const first = start + duration - 180;
      let total = duration;
      for (const day of days) if (day >= first && day < start) total++;
      if (total <= 90) {
        if (start + duration - 1 <= epochDay('9999-12-31')!) earliest = isoOfEpochDay(start);
        break;
      }
    }
  }
  return { europe, used, remaining: Math.max(0, 90 - used), earliest, undated, overLimit };
}
