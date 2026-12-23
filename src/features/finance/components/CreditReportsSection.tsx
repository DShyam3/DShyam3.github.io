import { useEffect, useRef, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { Button } from '@/components/ui/button';
import { useDeleteConfirm } from '@/hooks/useDeleteConfirm';
import { BUREAU_BANDS, type BureauKey } from '@/lib/finance/credit';
import { BUREAU_NAMES, scoreLines, type ScoreLine } from '@/lib/finance/credit-history';
import { toISODate } from '@/lib/finance/dates';
import type { CreditBureauConfig } from '@/lib/finance/types';
import { formatDayMonth } from '@/lib/format-date';
import { cn } from '@/lib/utils';
import { useFinanceData } from '../FinanceDataContext';
import { Bands, Change, ScoreHistory, scoreText } from '../next/credit/ScoreHistory';
import { AppName, ScoreSheet, type ScoreTarget } from '../next/credit/ScoreSheet';
import { useCreditScores } from '../next/credit/useCreditScores';
import { CARD, OpenRow } from '../next/ui';

/** The three bureaus side by side in words, each against its own maximum: their scales are not one scale. */
export default function CreditReportsSection() {
  const { creditBureaus, creditScores } = useFinanceData();
  const { remove, ...scores } = useCreditScores();
  const { askDelete, deleteDialog } = useDeleteConfirm();
  const [open, setOpen] = useState<readonly BureauKey[]>([]);
  const [sheet, setSheet] = useState<{ target: ScoreTarget; open: boolean; key: number }>({ target: 'new', open: false, key: 0 });
  const show = (target: ScoreTarget) => setSheet(now => ({ target, open: true, key: now.key + 1 }));
  // By its key: a save that ends late closes its own card, not one opened since.
  const close = (key: number) => setSheet(now => (now.key === key ? { ...now, open: false } : now));

  // `?log=scores` opens the log step, for a link straight to it.
  const section = useRef<HTMLElement>(null);
  const [params, setParams] = useSearchParams();
  const asked = params.get('log') === 'scores';
  useEffect(() => {
    if (!asked) return;
    section.current?.scrollIntoView({ block: 'center' });
    show('new');
    setParams(now => { now.delete('log'); return now; }, { replace: true });
  }, [asked, setParams]);

  const today = toISODate(new Date());
  const logged = creditBureaus.some(b => creditScores[b.key].some(e => e.date.slice(0, 7) === today.slice(0, 7)));
  return (
    <section ref={section} aria-labelledby="credit-reports" className={cn(CARD, 'min-w-0 p-4 [container-type:inline-size] sm:p-5')}>
      <div className="flex items-center justify-between gap-3">
        <h3 id="credit-reports" className="text-base font-semibold">Credit reports</h3>
        <Button variant={logged ? 'outline' : 'default'} onClick={() => show('new')}>
          {logged ? 'Log scores' : `Log ${new Date().toLocaleDateString('en-GB', { month: 'long' })}`}
        </Button>
      </div>
      <ul className="-mb-2 pt-2">
        {creditBureaus.map(bureau => {
          const lines = scoreLines(bureau.key, creditScores[bureau.key]);
          return (
            <OpenRow
              key={bureau.key}
              open={open.includes(bureau.key)}
              onToggle={() => setOpen(now => (now.includes(bureau.key) ? now.filter(k => k !== bureau.key) : [...now, bureau.key]))}
              face={<BureauFace bureau={bureau} line={lines[0]} thisYear={today.slice(0, 4)} />}
            >
              {lines.length > 0
                ? <ScoreHistory bureau={bureau.key} name={BUREAU_NAMES[bureau.key]} lines={lines} onOpen={entry => show({ bureau: bureau.key, id: entry.id })} />
                : (
                  <>
                    <Button variant="outline" className="bg-card" onClick={() => show('new')}>Log the first score</Button>
                    <Bands bureau={bureau.key} current={null} />
                  </>
                )}
            </OpenRow>
          );
        })}
      </ul>
      <ScoreSheet
        key={sheet.key}
        {...scores}
        target={sheet.target}
        open={sheet.open}
        onOpenChange={next => { if (!next) close(sheet.key); }}
        onDelete={(bureau, entry) => askDelete({
          title: `Delete ${BUREAU_NAMES[bureau]} ${scoreText(entry.score)}`,
          description: `From ${formatDayMonth(entry.date, { withYear: true })}${entry.storagePath ? ', with its report' : ''}. This cannot be undone.`,
          // Not awaited: after a timeout the reload waits 30 s, and the dialog would stay locked.
          onConfirm: () => { close(sheet.key); void remove(bureau, entry); },
        })}
      />
      {deleteDialog}
    </section>
  );
}

/** One bureau's newest score. Three lines on a phone, one across a wide card. */
function BureauFace({ bureau, line, thisYear }: { bureau: CreditBureauConfig; line: ScoreLine | undefined; thisYear: string }) {
  const bands = BUREAU_BANDS[bureau.key];
  const band = line ? bands.findIndex(b => b.name === line.band) : -1;
  // Past every band fills them all; no score fills none.
  const at = line && band < 0 ? bands.length : band;
  return (
    <span className="flex flex-col gap-1 [@container(min-width:48rem)]:grid [@container(min-width:48rem)]:grid-cols-[minmax(0,1fr)_9rem_minmax(0,1.25fr)_9rem_11rem] [@container(min-width:48rem)]:items-center [@container(min-width:48rem)]:gap-x-6">
      <span className="flex items-baseline justify-between gap-3 [@container(min-width:48rem)]:contents">
        <span className="flex min-w-0 flex-wrap items-baseline gap-x-2 text-sm font-bold">{BUREAU_NAMES[bureau.key]}<AppName bureau={bureau} /></span>
        <span className="shrink-0 whitespace-nowrap tabular-nums [@container(min-width:48rem)]:order-2 [@container(min-width:48rem)]:text-right">
          <b className="text-base">{line ? scoreText(line.entry.score) : '–'}</b> <span className="text-xs text-muted-foreground">of {scoreText(bureau.maxScore)}</span>
        </span>
      </span>
      <span aria-hidden="true" className="flex gap-1">
        {bands.map((band, i) => <span key={band.name} className={cn('h-2 flex-1 rounded-full', i <= at ? 'bg-chart-1' : 'bg-muted')} />)}
      </span>
      <span className="flex flex-wrap items-baseline justify-between gap-x-3 text-xs [@container(min-width:48rem)]:contents">
        <span className="[@container(min-width:48rem)]:order-1">
          {line ? <b>{line.band}</b> : <span className="text-muted-foreground">No score yet</span>}
          {line?.was && <span className={line.moved > 0 ? 'text-positive' : 'text-destructive'}>, was {line.was}</span>}
        </span>
        {line && (
          <span className="[@container(min-width:48rem)]:order-3 [@container(min-width:48rem)]:text-right">
            <Change by={line.change} same="no change" first="first score" /> <span className="text-muted-foreground">on {formatDayMonth(line.entry.date, { withYear: line.entry.date.slice(0, 4) !== thisYear })}</span>
          </span>
        )}
      </span>
    </span>
  );
}
