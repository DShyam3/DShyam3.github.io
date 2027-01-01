import { useRef, useState } from 'react';
import { Paperclip, X } from '@/components/ui/icons';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { PillCardContent } from '@/components/ui/pill-card';
import { Sheet, SheetTitle } from '@/components/ui/sheet';
import type { BureauKey } from '@/lib/finance/credit';
import { bandName, BUREAU_NAMES, scoreBefore, scoreOn, typedScore } from '@/lib/finance/credit-history';
import { toISODate } from '@/lib/finance/dates';
import type { CreditBureauConfig, CreditScoreEntry } from '@/lib/finance/types';
import { formatDayMonth } from '@/lib/format-date';
import { focusOpensKeyboard } from '@/components/layout/useReturnFocus';
import { cn } from '@/lib/utils';
import { useFinanceData } from '../../FinanceDataContext';
import { editedFields } from '../../save-safety';
import { LINK } from '../ui';
import { Change, scoreText } from './ScoreHistory';
import type { useCreditScores } from './useCreditScores';

/** What the card is for: a new month's scores, or one score already there. */
export type ScoreTarget = 'new' | { bureau: BureauKey; id: string };

type Scores = Pick<ReturnType<typeof useCreditScores>, 'saving' | 'log' | 'correct' | 'openReport'>;

/** The app a bureau's score is read in, small beside it, also when the two share a name. */
export const AppName = ({ bureau }: { bureau: CreditBureauConfig }) =>
  <span className="text-xs font-normal text-muted-foreground">{bureau.label}</span>;

/** Logs a month's scores, or corrects one. Mount it with a new `key` per opening so it starts empty. */
export function ScoreSheet({ target, open, onOpenChange, onDelete, saving, log, correct, openReport }: Scores & {
  target: ScoreTarget;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onDelete: (bureau: BureauKey, entry: CreditScoreEntry) => void;
}) {
  const { creditBureaus, creditScores } = useFinanceData();
  const today = toISODate(new Date());
  const editing = target === 'new' ? undefined : creditScores[target.bureau].find(e => e.id === target.id);
  const [base] = useState(editing);
  const [date, setDate] = useState(editing?.date ?? today);
  const [typed, setTyped] = useState<Partial<Record<BureauKey, string>>>(target !== 'new' && editing ? { [target.bureau]: String(editing.score) } : {});
  const [reports, setReports] = useState<Partial<Record<BureauKey, File>>>({});
  const [tried, setTried] = useState(false);
  const form = useRef<HTMLFormElement>(null);
  const heading = useRef<HTMLHeadingElement>(null);

  const rows = creditBureaus.filter(b => target === 'new' || b.key === target.bureau).map(bureau => {
    const entries = creditScores[bureau.key];
    const score = typedScore(typed[bureau.key] ?? '', bureau.maxScore);
    const before = scoreBefore(entries, date, editing?.id);
    const sameDay = scoreOn(entries, date, editing?.id);
    const problem = Number.isNaN(score) ? `Type 0 to ${scoreText(bureau.maxScore)}`
      : score !== null ? (editing && sameDay && date !== editing.date ? `There is already a score on ${formatDayMonth(date)}` : null)
      : editing ? 'Type a score, or delete it'
      : reports[bureau.key] ? 'Type the score too' : null;
    return { bureau, key: bureau.key, score, before, sameDay, problem };
  });
  const ready = rows.filter(r => r.score !== null && !r.problem);
  const badDate = !date || date > today;

  const save = async () => {
    setTried(true);
    if (badDate || rows.some(r => r.problem) || ready.length === 0) {
      requestAnimationFrame(() => form.current?.querySelector<HTMLElement>('[aria-invalid="true"]')?.focus());
      return;
    }
    const saved = target !== 'new' && editing && base
      // Only what was changed here, over the score as it is now.
      ? await correct(target.bureau, { ...editing, ...editedFields(base, { ...base, date, score: ready[0]!.score! }) }, reports[target.bureau])
      : await log(date, Object.fromEntries(ready.map(r => [r.key, r.score!])), reports);
    if (saved) onOpenChange(false);
  };

  const month = new Date(`${date || today}T12:00`).toLocaleDateString('en-GB', { month: 'long' });
  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <PillCardContent
        aria-describedby={undefined}
        // Straight to typing for a new month, unless that brings a keyboard up over the scores. One score may be opened only to read its report.
        onOpenAutoFocus={e => { e.preventDefault(); (editing || focusOpensKeyboard() ? heading.current : form.current?.querySelector<HTMLElement>('[inputmode]'))?.focus({ preventScroll: true }); }}
      >
        <SheetTitle ref={heading} tabIndex={-1} className="text-base font-bold outline-none">{target === 'new' ? `Log ${month}` : `${BUREAU_NAMES[target.bureau]} score`}</SheetTitle>
        {target !== 'new' && !editing ? <p className="text-sm text-muted-foreground">This score has been deleted.</p> : (
          // Scores are not money, so they stay readable while Finance hides figures.
          <form ref={form} noValidate data-reveal-figures="true" className="flex flex-col gap-2" onSubmit={e => { e.preventDefault(); void save(); }}>
            <label className="flex items-center justify-between gap-3 text-sm">
              Checked on
              <Input type="date" value={date} max={today} aria-invalid={tried && badDate} aria-describedby="score-date-problem" onChange={e => setDate(e.target.value)} className="min-h-11 w-40 aria-[invalid=true]:border-destructive" />
            </label>
            <p id="score-date-problem" aria-live="polite" className="text-right text-xs text-destructive empty:hidden">{tried && badDate && 'Pick a day up to today'}</p>
            {rows.map(({ bureau, key, score, before, sameDay, problem }) => {
              const file = reports[key];
              const bad = problem && (tried || Number.isNaN(score) || (editing && score !== null));
              return (
                <div key={key} className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-3 border-t border-border pt-2">
                  <label htmlFor={`score-${key}`} className="flex flex-wrap items-baseline gap-x-2 self-end pb-1 text-sm font-bold">
                    {editing ? 'Score' : BUREAU_NAMES[key]}{!editing && <AppName bureau={bureau} />}
                  </label>
                  <Input
                    id={`score-${key}`}
                    inputMode="numeric"
                    autoComplete="off"
                    maxLength={5}
                    placeholder={before && String(before.score)}
                    value={typed[key] ?? ''}
                    aria-invalid={!!bad}
                    aria-describedby={`score-${key}-now`}
                    onChange={e => setTyped(now => ({ ...now, [key]: e.target.value }))}
                    className="min-h-11 w-24 justify-self-end text-right tabular-nums aria-[invalid=true]:border-destructive"
                  />
                  <span id={`score-${key}-now`} aria-live="polite" className={cn('self-start text-xs', bad ? 'text-destructive' : 'text-muted-foreground')}>
                    {bad ? problem
                      : score === null || Number.isNaN(score) ? (before ? `${scoreText(before.score)} on ${formatDayMonth(before.date)}` : `Up to ${scoreText(bureau.maxScore)}`)
                      : <>
                          <Change by={before ? score - before.score : null} same="No change" first="First score" />{' '}
                          <span className="text-foreground">{bandName(key, score)}</span>
                          {sameDay && `, replaces ${scoreText(sameDay.score)}`}
                        </>}
                  </span>
                  {file ? (
                    <button
                      type="button"
                      aria-label={`Remove ${file.name}`}
                      onClick={() => setReports(now => { const next = { ...now }; delete next[key]; return next; })}
                      className={cn(LINK, 'my-0 min-w-0 max-w-40 gap-2 justify-self-end text-xs')}
                    >
                      <span className="truncate">{file.name}</span><X className="size-3 shrink-0" aria-hidden="true" />
                    </button>
                  ) : <label className={cn(LINK, 'relative my-0 min-w-0 max-w-40 cursor-pointer gap-2 justify-self-end text-xs focus-within:ring-2 focus-within:ring-ring')}>
                    <Paperclip className="size-3 shrink-0" aria-hidden="true" />
                    <span>{editing?.storagePath ? 'Replace report' : 'Add report'}</span>
                    <input
                      type="file"
                      accept="application/pdf,image/png,image/jpeg"
                      aria-label={`${BUREAU_NAMES[key]} report, a PDF or a picture`}
                      className="absolute inset-0 cursor-pointer opacity-0"
                      onChange={e => { const chosen = e.target.files?.[0]; if (chosen) setReports(now => ({ ...now, [key]: chosen })); }}
                    />
                  </label>}
                </div>
              );
            })}
            <div className="flex flex-wrap gap-2 pt-2">
              <Button type="submit" disabled={saving || (target === 'new' && ready.length === 0 && !rows.some(r => r.problem))} className="flex-1">
                {saving ? 'Saving' : target === 'new' && ready.length > 0 ? `Save ${ready.length} ${ready.length === 1 ? 'score' : 'scores'}` : 'Save'}
              </Button>
              {target !== 'new' && editing && (
                <>
                  {editing.storagePath && <Button type="button" variant="outline" className="flex-auto" onClick={() => void openReport(editing.storagePath!)}>Open report</Button>}
                  <Button type="button" variant="outline" className="flex-auto text-destructive" disabled={saving} onClick={() => onDelete(target.bureau, editing)}>Delete</Button>
                </>
              )}
            </div>
          </form>
        )}
      </PillCardContent>
    </Sheet>
  );
}
