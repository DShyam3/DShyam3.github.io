import { useState, type PointerEvent } from 'react';
import { ChevronRight, Paperclip } from '@/components/ui/icons';
import { BUREAU_BANDS, type BureauKey } from '@/lib/finance/credit';
import type { ScoreLine } from '@/lib/finance/credit-history';
import type { CreditScoreEntry } from '@/lib/finance/types';
import { formatDayMonth, formatMonthYear, formatShortDate } from '@/lib/format-date';
import { cn } from '@/lib/utils';
import { LINK } from '../ui';
import { scoreChart } from './chart-model';

/** Scores listed before the rest are asked for. */
const LISTED = 6;

export const scoreText = (score: number) => score.toLocaleString('en-GB');

/** `+16`, `−12` or the words for no change and no score before it. */
export function Change({ by, same = 'same', first = 'first' }: { by: number | null; same?: string; first?: string }) {
  if (!by) return <span className="text-muted-foreground">{by === null ? first : same}</span>;
  return <span className={cn('tabular-nums', by > 0 ? 'text-positive' : 'text-destructive')}>{by > 0 ? '+' : '−'}{scoreText(Math.abs(by))}</span>;
}

/** What is behind one bureau: its line among its own bands, and every score, each opening as a card. */
export function ScoreHistory({ bureau, name, lines, onOpen }: { bureau: BureauKey; name: string; lines: readonly ScoreLine[]; onOpen: (entry: CreditScoreEntry) => void }) {
  const [all, setAll] = useState(false);
  return (
    <div className="grid grid-cols-1 gap-1 [@container(min-width:48rem)]:grid-cols-2 [@container(min-width:48rem)]:gap-8">
      <div className="flex min-w-0 flex-col gap-1">
        {lines.length > 1 && <ScoreLineChart bureau={bureau} name={name} entries={lines.map(l => l.entry).reverse()} />}
        <Bands bureau={bureau} current={lines[0]!.band} />
      </div>
      <div className="min-w-0">
        <ul className="flex flex-col">
          {(all ? lines : lines.slice(0, LISTED)).map(({ entry, change, band, moved }) => (
            <li key={entry.id} className="border-t border-border first:border-t-0">
              <button
                type="button"
                onClick={() => onOpen(entry)}
                className="flex min-h-11 w-full items-center gap-2 rounded-lg text-left text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              >
                <span className="flex min-w-0 flex-1 flex-wrap items-baseline gap-x-3 text-xs">
                  <span className="w-[10ch] shrink-0 whitespace-nowrap tabular-nums text-muted-foreground">{formatShortDate(entry.date)}</span>
                  <span className={cn(moved > 0 && 'text-positive', moved < 0 && 'text-destructive')}>{band}</span>
                </span>
                {entry.storagePath && <Paperclip className="size-3 shrink-0 text-muted-foreground" aria-label="Report kept" />}
                <span className="shrink-0 font-bold tabular-nums">{scoreText(entry.score)}</span>
                <span className="w-[5ch] shrink-0 text-right text-xs"><Change by={change} /></span>
                <ChevronRight className="size-4 shrink-0 text-muted-foreground" aria-hidden="true" />
              </button>
            </li>
          ))}
        </ul>
        {lines.length > LISTED && (
          <button type="button" aria-expanded={all} onClick={() => setAll(!all)} className={cn(LINK, '-mb-2 mt-0')}>{all ? `Show the last ${LISTED}` : `Show all ${lines.length}`}</button>
        )}
      </div>
    </div>
  );
}

/** What each band runs from and to. The words only, never what to do about it. */
export function Bands({ bureau, current }: { bureau: BureauKey; current: string | null }) {
  const [open, setOpen] = useState(false);
  const bands = BUREAU_BANDS[bureau];
  return (
    <div>
      <button type="button" aria-expanded={open} onClick={() => setOpen(!open)} className={cn(LINK, 'my-0')}>{open ? 'Hide bands' : `All ${bands.length} bands`}</button>
      {open && (
        <dl className="flex flex-col gap-1 text-xs text-muted-foreground">
          {[...bands].reverse().map(b => (
            <div key={b.name} className={cn('flex justify-between gap-3', b.name === current && 'font-bold text-foreground')}>
              <dt>{b.name}</dt>
              <dd className="tabular-nums">{scoreText(b.min)}–{scoreText(b.max)}</dd>
            </div>
          ))}
        </dl>
      )}
    </div>
  );
}

/** Two years of one bureau's scores over its own bands. The list beside it says the same in words, so this is a picture to a screen reader. */
function ScoreLineChart({ bureau, name, entries }: { bureau: BureauKey; name: string; entries: readonly CreditScoreEntry[] }) {
  const [picked, setPicked] = useState<string>();
  const { stripes, points } = scoreChart(bureau, entries);
  // Older scores can all be past the two years drawn, and one dot is no line.
  if (points.length < 2) return null;
  const [first, last] = [points[0]!, points[points.length - 1]!];
  const on = points.find(p => p.entry.id === picked) ?? last;
  const oneMonth = first.entry.date.slice(0, 7) === last.entry.date.slice(0, 7);
  const end = oneMonth ? formatDayMonth : formatMonthYear;
  const pick = (e: PointerEvent<HTMLDivElement>) => {
    const box = e.currentTarget.getBoundingClientRect();
    const x = ((e.clientX - box.left) / box.width) * 100;
    setPicked(points.reduce((near, p) => (Math.abs(p.x - x) < Math.abs(near.x - x) ? p : near)).entry.id);
  };
  return (
    <figure className="m-0 text-xs">
      <div className="ml-[7.5rem] mr-2 h-5">
        <b className="relative inline-block whitespace-nowrap tabular-nums" style={{ left: `${on.x}%`, transform: `translateX(-${on.x}%)` }}>{scoreText(on.entry.score)}, {formatShortDate(on.entry.date)}</b>
      </div>
      <div
        role="img"
        aria-label={`${name} from ${scoreText(first.entry.score)} in ${formatMonthYear(first.entry.date)} to ${scoreText(last.entry.score)} in ${formatMonthYear(last.entry.date)}`}
        className="relative h-36"
      >
        {stripes.map(({ name: band, bottom, height }, i) => (
          <span key={band} className={cn('absolute inset-x-0 flex items-center rounded-lg border-y border-well pl-2', i % 2 ? 'bg-card' : 'bg-card/50')} style={{ bottom: `${bottom}%`, height: `${height}%` }}>
            {height > 12 && <span className="text-muted-foreground">{band}</span>}
          </span>
        ))}
        <div className="absolute inset-y-0 left-[7.5rem] right-2 touch-pan-y" onPointerDown={pick} onPointerMove={pick}>
          <svg viewBox="0 0 100 100" preserveAspectRatio="none" className="absolute inset-0 size-full overflow-visible" fill="none">
            <line x1={on.x} x2={on.x} y1={0} y2={100 - on.y} className="stroke-foreground" vectorEffect="non-scaling-stroke" />
            <polyline points={points.map(p => `${p.x},${100 - p.y}`).join(' ')} className="stroke-chart-1" strokeWidth={2.5} strokeLinejoin="round" strokeLinecap="round" vectorEffect="non-scaling-stroke" />
          </svg>
          <span className="absolute size-3 -translate-x-1/2 translate-y-1/2 rounded-full border-2 border-card bg-chart-1" style={{ left: `${on.x}%`, bottom: `${on.y}%` }} />
        </div>
      </div>
      <figcaption className="ml-[7.5rem] mr-2 flex justify-between pt-1 text-muted-foreground">
        <span>{end(first.entry.date)}</span><span className="text-right">{end(last.entry.date)}</span>
      </figcaption>
    </figure>
  );
}
