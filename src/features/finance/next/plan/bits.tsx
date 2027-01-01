/** The small pieces the Plan cards share. */

import { useState, type ReactNode } from 'react';
import { Minus, PiggyBank, Plus, Wallet } from '@/components/ui/icons';
import { cn } from '@/lib/utils';
import { MARK_SHAPE } from '../../components/MerchantAvatar';
import { poundsOf } from '../../utils/calculations';
import { Onward } from '../accounts/BankList';
import { FOCUS, PRESS } from '../links/pieces';
import { asTyped } from '../spending/budgets-model';
import { ROW } from '../ui';
import type { Tone } from './plan-model';

export const TONE: Record<Tone, string> = { good: 'text-positive', warn: 'text-chart-4', bad: 'text-destructive' };
/** A small press inside an opened row. */
export const PILL = cn('inline-flex min-h-11 items-center justify-center rounded-full bg-card px-4 text-sm font-medium', PRESS);
export const TEXT_LINK = cn('inline-flex min-h-11 items-center gap-2 rounded text-left underline decoration-border underline-offset-4 [@media(hover:hover)_and_(pointer:fine)]:hover:decoration-foreground', FOCUS);

/** What takes the focus for a part of the page: a slider's handle, or the row its words are in. */
export const pressAt = (id: string): HTMLElement | null => {
  const at = document.getElementById(id);
  return at?.querySelector<HTMLElement>('[role="slider"]') ?? at?.closest('button') ?? at;
};
/** Moves the focus once the page is drawn: what had it is going. */
export const focusOn = (id: string) => requestAnimationFrame(() => pressAt(id)?.focus({ preventScroll: true }));
/** Puts a part of the page on screen, and the focus on what can be changed there. */
export function goTo(id: string) {
  document.getElementById(id)?.scrollIntoView({ block: 'center', behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
  focusOn(id);
}

/** When something happens, in the column every list on the page starts with. */
export const When = ({ top, under }: { top: ReactNode; under?: ReactNode }) => (
  <span className="flex w-10 shrink-0 flex-col text-sm tabular-nums"><b>{top}</b>{under && <span className="text-xs text-muted-foreground">{under}</span>}</span>
);

/** A row's sign gives way to its words on the narrowest screens. */
export const SPARE = '[@container(max-width:22rem)]:hidden';

const MARK = { pay: [Wallet, 'bg-chart-2/15 text-chart-2'], put: [PiggyBank, 'bg-ribbon text-ribbon-foreground'] } as const;
/** The sign for something that is not a bill or a bank: pay, money put away, a spend being tried, or an emoji. */
export function Mark({ sign }: { sign: string }) {
  const [Icon, tint] = MARK[sign as keyof typeof MARK] ?? [null, sign === '?' ? 'border border-dashed border-muted-foreground font-bold' : 'bg-muted'];
  return <span aria-hidden="true" className={cn('grid size-9 shrink-0 place-items-center text-lg leading-none', SPARE, MARK_SHAPE, tint)}>{Icon ? <Icon className="size-4" /> : sign}</span>;
}

/** A row that leads somewhere else. */
export const GoRow = ({ onClick, children }: { onClick: () => void; children: ReactNode }) => (
  <li className="border-t border-border first:border-t-0"><button type="button" onClick={onClick} className={ROW}>{children}<Onward /></button></li>
);

/** A label with its answer at the right edge. Several go in a `dl`. */
export const Line = ({ label, children, className }: { label: string; children: ReactNode; className?: string }) => (
  <div className="flex min-h-9 items-center justify-between gap-3 text-sm">
    <dt className="min-w-0">{label}</dt>
    <dd className={cn('max-w-[65%] text-right tabular-nums [overflow-wrap:break-word]', className)}>{children}</dd>
  </div>
);

/** An amount a month with less and more beside it. It takes effect as it is typed; saving is the page's. */
export function Stepper({ id, label, amount, step, onSet }: { id: string; label: string; amount: number; step: (way: 1 | -1) => number; onSet: (amount: number) => void }) {
  const [text, setText] = useState<string | null>(null);
  const shown = text ?? asTyped(amount);
  const wrong = shown.trim() !== '' && poundsOf(shown) === null;
  const press = (way: 1 | -1) => { setText(null); onSet(step(way)); };
  return (
    <span className="flex shrink-0 items-center rounded-full bg-card">
      <button type="button" aria-label="Less" aria-disabled={amount <= 0} onClick={() => { if (amount > 0) press(-1); }} className={cn('grid size-11 place-items-center rounded-full aria-disabled:opacity-40', PRESS)}><Minus aria-hidden="true" className="size-4" /></button>
      <span className="flex items-center text-lg font-bold">
        £
        <input
          id={id}
          inputMode="decimal"
          autoComplete="off"
          aria-label={label}
          aria-invalid={wrong}
          value={shown}
          onFocus={e => e.target.select()}
          onChange={e => { setText(e.target.value); const typed = poundsOf(e.target.value); if (typed !== null) onSet(typed); }}
          onBlur={() => setText(null)}
          className={cn('min-h-11 min-w-11 rounded bg-transparent p-0 tabular-nums aria-[invalid=true]:text-destructive', FOCUS)}
          style={{ width: `calc(${Math.min(9, Math.max(2, shown.length))}ch + 4px)` }}
        />
      </span>
      <button type="button" aria-label="More" onClick={() => press(1)} className={cn('grid size-11 place-items-center rounded-full', PRESS)}><Plus aria-hidden="true" className="size-4" /></button>
    </span>
  );
}
