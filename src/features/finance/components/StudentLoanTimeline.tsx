/**
 * A student loan's life, month by month: a bar for each year, a slider to any
 * month, and play. The reading above describes the month under the slider;
 * every figure in it is a field of that month in `simulateStudentLoan`'s
 * result. Nothing is computed here but formatting.
 */

import { useEffect, useMemo, useRef, useState } from 'react';
import { Pause, Play } from '@/components/ui/icons';
import { Button } from '@/components/ui/button';
import { formatWholeGBP } from '@/features/finance/utils/calculations';
import type { StudentLoanPhase, StudentLoanSimResult } from '@/lib/finance';
import { cn } from '@/lib/utils';
import { Est, HALVES, Line, LINES, SECOND } from '../next/loan/bits';
import { monthYear, percent } from '../next/loan/loan-model';
import { FIGURE } from '../next/ui';

const PHASE_LABEL: Record<StudentLoanPhase, string> = {
  study: 'Studying',
  pre_repayment: 'Not repaying yet',
  repayment: 'Repaying',
};

/** About six seconds end to end, whatever the length of the loan. */
const PLAY_MS = 6000;
const FRAME_MS = 40;

export function StudentLoanTimeline({ result, realTerms, today }: {
  result: StudentLoanSimResult;
  realTerms: boolean;
  /** YYYY-MM-DD */
  today: string;
}) {
  const { months } = result;
  const todayMonth = `${today.slice(0, 7)}-01`;
  const [index, setIndex] = useState(() => Math.max(0, months.findIndex(m => m.date === todayMonth)));
  const [playing, setPlaying] = useState(false);
  // Play runs the loan from the first draw unless it was paused part-way, so
  // the growth while studying is part of what you watch.
  const [paused, setPaused] = useState(false);
  const timer = useRef<number | null>(null);

  // A new result can be shorter than the last; keep the slider on it.
  const last = Math.max(months.length - 1, 0);
  const at = Math.min(index, last);

  useEffect(() => {
    if (!playing) return;
    const step = Math.max(1, Math.round(months.length / (PLAY_MS / FRAME_MS)));
    timer.current = window.setInterval(() => {
      setIndex(i => {
        const next = Math.min(i + step, months.length - 1);
        if (next >= months.length - 1) setPlaying(false);
        return next;
      });
    }, FRAME_MS);
    return () => {
      if (timer.current !== null) window.clearInterval(timer.current);
      timer.current = null;
    };
  }, [playing, months.length]);

  // One bar a year, and the last month. A write-off leaves nothing owed, so its bar is what was written off.
  const bars = useMemo(() => {
    const writtenOff = realTerms ? result.writtenOffReal : result.writtenOff;
    return months.flatMap((m, i) => (i % 12 === 0 || i === months.length - 1
      ? [{ i, owed: i === months.length - 1 && result.outcome === 'written_off' ? writtenOff : realTerms ? m.balanceReal : m.balance }]
      : []));
  }, [months, realTerms, result]);

  if (months.length === 0) return <p className="m-0 text-sm text-muted-foreground">Add some borrowing to see the loan play out.</p>;

  const month = months[at];
  const isEnd = at === last && result.outcome !== 'horizon';
  const isWriteOff = isEnd && result.outcome === 'written_off';
  const owed = isWriteOff ? (realTerms ? result.writtenOffReal : result.writtenOff) : realTerms ? month.balanceReal : month.balance;
  const top = Math.max(...bars.map(b => b.owed), 1);
  const lit = bars.reduce((best, b, j) => (Math.abs(b.i - at) < Math.abs(bars[best].i - at) ? j : best), 0);

  const moveTo = (i: number) => { setPlaying(false); setPaused(false); setIndex(i); };
  const togglePlay = () => {
    if (playing) { setPlaying(false); setPaused(true); return; }
    // Reduced motion still gets the result, without the journey.
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) { setIndex(last); return; }
    if (!paused || at >= last) setIndex(0);
    setPaused(false);
    setPlaying(true);
  };

  return (
    <div className={HALVES}>
      <div className="flex min-w-0 flex-col gap-4">
        {/* Silent while playing: 150 announcements in six seconds is noise. */}
        <div className="flex flex-col gap-2" aria-live={playing ? 'off' : 'polite'}>
          <p className="m-0 text-sm text-muted-foreground">
            {monthYear(month.date)} · {isWriteOff ? 'Written off' : isEnd ? 'Cleared' : PHASE_LABEL[month.phase]}
            {month.date >= todayMonth && <Est />}{realTerms && ' · today’s money'}
          </p>
          <p className={cn(FIGURE, 'm-0 text-2xl')}>{formatWholeGBP(owed)}</p>
          <dl className="m-0 flex justify-between gap-2 text-sm [&>:last-child]:text-right [&_dd]:m-0 [&_dd]:whitespace-nowrap [&_dd]:font-bold [&_dd]:tabular-nums [&_dt]:text-xs [&_dt]:text-muted-foreground">
            <div><dt>Interest</dt><dd>{percent(month.annualRate)}</dd></div>
            <div><dt>A month{realTerms && ', in cash'}</dt><dd>{formatWholeGBP(month.payment)}</dd></div>
            <div><dt>Paid</dt><dd>{formatWholeGBP(realTerms ? month.cumulativePaidReal : month.cumulativePaid)}</dd></div>
          </dl>
          {month.pendingTopUp >= 1 && !isEnd && (
            <p className="m-0 text-xs text-muted-foreground">Plus {formatWholeGBP(month.pendingTopUp)} interest waiting on HMRC</p>
          )}
        </div>

        {/* The slider under the bars does the same from the keyboard. */}
        <div className="flex flex-col gap-1">
          <div
            aria-hidden="true"
            className="flex h-24 cursor-pointer items-end gap-px [@container(min-width:26rem)]:gap-1"
            onClick={e => {
              const box = e.currentTarget.getBoundingClientRect();
              moveTo(bars[Math.min(bars.length - 1, Math.max(0, Math.floor(((e.clientX - box.left) / box.width) * bars.length)))].i);
            }}
          >
            {bars.map((b, j) => (
              <span key={b.i} className={cn('min-h-0.5 flex-1 rounded-t-sm', j === lit ? 'bg-chart-2' : 'bg-chart-2/30')} style={{ height: `${(b.owed / top) * 100}%` }} />
            ))}
          </div>
          <div className="flex justify-between text-xs text-muted-foreground">
            <span>{months[0].date.slice(0, 4)}</span><span>Owed, year by year</span><span>{months[last].date.slice(0, 4)}</span>
          </div>
        </div>

        <div className="flex items-center gap-3">
          <Button type="button" variant="ghost" size="icon" className="rounded-full bg-card" onClick={togglePlay} aria-label={playing ? 'Pause' : 'Play the loan from start to end'}>
            {playing ? <Pause className="h-4 w-4" aria-hidden /> : <Play className="h-4 w-4" aria-hidden />}
          </Button>
          <input
            type="range"
            min={0}
            max={last}
            step={1}
            value={at}
            onChange={e => moveTo(Number(e.target.value))}
            aria-label="Month"
            aria-valuetext={`${monthYear(month.date)}, ${formatWholeGBP(owed)} ${isWriteOff ? 'written off' : 'owed'}`}
            className="h-2 min-w-0 flex-1 cursor-pointer accent-primary [@media(pointer:coarse)]:h-11"
          />
        </div>

      </div>

      <div className={cn(SECOND, 'flex flex-col gap-2')}>
        <h3 className="m-0 text-sm font-bold">Over the whole loan<Est /></h3>
        <dl className={LINES}>
          {/* A peak and a running interest total are not payments, so there is no one date to put them in today's money from. */}
          <Line label={`Highest, ${monthYear(result.peakDate)}${realTerms ? ', in cash' : ''}`} value={formatWholeGBP(result.peakBalance)} />
          <Line label={`Interest added${realTerms ? ', in cash' : ''}`} value={formatWholeGBP(result.totalInterest)} />
          <Line label={result.monthsRepaying >= 18 ? `Paid over ${Math.round(result.monthsRepaying / 12)} years` : 'Paid in all'} value={formatWholeGBP(realTerms ? result.totalPaidReal : result.totalPaid)} />
          <Line label="Written off" value={formatWholeGBP(realTerms ? result.writtenOffReal : result.writtenOff)} />
        </dl>
      </div>
    </div>
  );
}
