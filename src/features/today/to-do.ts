/** What the apps other than Finance want done, worded for one list. Each app's own rule finds it; nothing here is stored. */
import { NEEDS_ATTENTION, jobName, jobState, type ScheduledJob } from '@/features/dev/jobs';
import { daysLeft, endingWarranties } from '@/features/inventory/warranty';
import type { InventoryRow } from '@/features/inventory/types';
import { failingLinks, type CheckedLink, type LinkCheck } from '@/features/links/link-check';
import { questionsToAsk } from '@/features/travel/did-it-happen';
import type { TravelJournal } from '@/features/travel/journal-types';
import { recordAddress } from '@/collections/record-address';
import { toISODate } from '@/lib/finance/dates';
import { formatDayMonth } from '@/lib/format-date';

export interface ToDo {
  key: string;
  title: string;
  detail: string;
  to: string;
}

const capital = (text: string) => text.charAt(0).toUpperCase() + text.slice(1);

/** A list not read yet, or that failed, is left out: undefined. */
export function toDos({ journal, items, links, checks, jobs }: {
  journal?: TravelJournal;
  /** With the owner's private dates on them. */
  items?: InventoryRow[];
  links?: CheckedLink[];
  checks?: LinkCheck[];
  jobs?: readonly ScheduledJob[] | null;
}, now: Date): ToDo[] {
  const rows: ToDo[] = [];

  const asked = journal ? questionsToAsk(journal.trips, journal.itinerary, toISODate(now)) : [];
  if (asked[0]) {
    const { row } = asked[0];
    rows.push({
      key: 'travel',
      title: asked.length === 1 ? `Did ${row.title} happen?` : `${asked.length} past plans to confirm`,
      detail: asked.length === 1 ? `Travel · ${formatDayMonth(row.start_date ?? row.end_date, { withYear: true })}` : `Travel · ${row.title} first`,
      to: '/travel?view=trips',
    });
  }

  for (const { item, days } of endingWarranties(items ?? [], now)) {
    rows.push({ key: `warranty:${item.id}`, title: item.name, detail: `Warranty · ${capital(daysLeft(days))}`, to: recordAddress('/inventory', item.id) });
  }

  const failing = failingLinks(links ?? [], checks ?? []);
  if (failing[0]) {
    rows.push({
      key: 'links',
      title: failing.length === 1 ? `${failing[0].link.name} does not open` : `${failing.length} saved links do not open`,
      detail: 'Links',
      to: failing.length === 1 ? recordAddress('/links', failing[0].link.id) : '/links',
    });
  }

  // One switched off was switched off by the owner.
  const broken = (jobs ?? []).filter((job) => {
    const state = jobState(job, now.getTime());
    return state !== 'off' && NEEDS_ATTENTION.includes(state);
  });
  if (broken[0]) {
    rows.push({
      key: 'jobs',
      title: broken.length === 1 ? `${jobName(broken[0].job)} did not finish` : `${broken.length} nightly jobs did not finish`,
      detail: 'Dev Status',
      to: '/dev',
    });
  }
  return rows;
}
