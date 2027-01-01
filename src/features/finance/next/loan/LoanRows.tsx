import { useRef, useState, type ReactNode } from 'react';
import { flushSync } from 'react-dom';
import { TriangleAlert, type IconComponent } from '@/components/ui/icons';
import { Button } from '@/components/ui/button';
import { cn } from '@/lib/utils';
import { goTo } from '../plan/bits';
import { CARD, OpenRow } from '../ui';
import type { RatesTab } from './Rates';

export interface LoanRow {
  key: string;
  icon: IconComponent;
  name: string;
  /** A quiet second line under the name. */
  detail?: string;
  /** What the row comes to, at the right. */
  figure?: ReactNode;
  body: () => ReactNode;
}

/** The mark, name and figure of a row, here and on the row that leads to the simulator. */
export const RowFace = ({ icon: Icon, name, detail, figure }: Pick<LoanRow, 'icon' | 'name' | 'detail' | 'figure'>) => (
  <span className="flex min-w-0 items-center gap-3">
    {/* The narrowest phones need the room for the name. */}
    <span className="hidden size-9 shrink-0 place-items-center rounded-xl bg-well text-muted-foreground [@container(min-width:20rem)]:grid"><Icon className="size-4" aria-hidden="true" /></span>
    <span className="flex min-w-0 flex-1 flex-col text-sm font-medium">{name}{detail && <span className="text-xs font-normal text-muted-foreground">{detail}</span>}</span>
    {figure && <span className="shrink-0 whitespace-nowrap text-sm tabular-nums text-muted-foreground">{figure}</span>}
  </span>
);

const rowId = (key: string) => `loan-${key}`;

/** Everything behind the picture: one row each, opening in place. */
export function LoanRows({ label, rows, open, onToggle }: { label: string; rows: LoanRow[]; open: ReadonlySet<string>; onToggle: (key: string) => void }) {
  return (
    <ul aria-label={label} className={cn(CARD, 'm-0 list-none px-4 py-1 sm:px-6')}>
      {rows.map(r => (
        <OpenRow key={r.key} open={open.has(r.key)} onToggle={() => onToggle(r.key)} face={<span id={rowId(r.key)} className="block"><RowFace icon={r.icon} name={r.name} figure={r.figure} /></span>}>
          <div className="min-w-0 [container-type:inline-size]">{r.body()}</div>
        </OpenRow>
      ))}
    </ul>
  );
}

/** Which rows are open, and the way straight to adding a published rate. */
export function useLoanRows(firstTab: RatesTab) {
  const [open, setOpen] = useState<ReadonlySet<string>>(new Set());
  const [tab, setTab] = useState(firstTab);
  /** Put on the rates row's box. */
  const ratesRef = useRef<HTMLDivElement>(null);
  return {
    open,
    toggle: (key: string) => setOpen(o => {
      const next = new Set(o);
      if (!next.delete(key)) next.add(key);
      return next;
    }),
    /** Opens a row and goes to it. */
    show: (key: string) => {
      flushSync(() => setOpen(o => new Set(o).add(key)));
      goTo(rowId(key));
    },
    tab,
    setTab,
    ratesRef,
    addRates: () => {
      flushSync(() => { setOpen(o => new Set(o).add('rates')); setTab('published'); });
      ratesRef.current?.focus();
    },
  };
}

/** Something to put right, with the button that does it. */
export const Notice = ({ children, action }: { children: ReactNode; action: ReactNode }) => (
  <li className="flex flex-wrap items-center gap-x-3 gap-y-1 py-2 text-sm">
    <TriangleAlert className="size-4 shrink-0 text-chart-4" aria-hidden="true" />
    <span className="min-w-0 flex-1 basis-48">{children}</span>
    {action}
  </li>
);

export const NoRatesNotice = ({ onAdd }: { onAdd: () => void }) => (
  <Notice action={<Button size="sm" variant="secondary" onClick={onAdd}>Add rates</Button>}>No published rate covers today. Using what is assumed.</Notice>
);

export const Notices = ({ children }: { children: ReactNode }) => (
  <ul aria-label="To check" className={cn(CARD, 'm-0 list-none divide-y divide-border px-4 py-1 sm:px-6')}>{children}</ul>
);
