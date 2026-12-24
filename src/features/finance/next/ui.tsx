import { useId, type ReactNode } from 'react';
import { ChevronDown } from 'lucide-react';
import { cn } from '@/lib/utils';

/** The pieces the finance pages share. */

export const CARD = 'rounded-2xl bg-card shadow-card';
/**
 * A page: cards one under another. The steps are the whole site's: DESIGN_SYSTEM.md, Spacing and containers.
 * src/theme/card-spacing.test.ts holds cards to them.
 */
export const STACK = 'flex min-w-0 flex-col gap-4 [container-type:inline-size] lg:gap-6';
/** Tall enough to press, without making the line it sits on taller. */
export const LINK = '-my-2 inline-flex min-h-11 items-center rounded-full text-sm font-medium text-muted-foreground underline-offset-4 [@media(hover:hover)_and_(pointer:fine)]:hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring';
/** The headline figure of a card. */
export const FIGURE = 'break-words font-medium tracking-tight tabular-nums';

/** A row of choices: in a card, and straight on the page. */
export const SEG_BOX = 'flex gap-1 rounded-full bg-muted p-1';
export const SEG_BAR = 'flex gap-1 rounded-full bg-card p-1 shadow-card';

export function Label({ children }: { children: string }) {
  return <span className="text-sm text-muted-foreground">{children}</span>;
}

/** One headline figure, sized by the tile it is in: -£100,000.00 stays on one line however many tiles share a row. */
export function Tile({ label, value, detail, positive, tone }: { label: string; value: string; detail: ReactNode; positive?: boolean; tone?: string }) {
  return (
    <div className={cn(CARD, 'flex min-w-0 flex-col gap-1 p-4 [container-type:inline-size] sm:p-6')}>
      <Label>{label}</Label>
      {/* A browser may break a line after a minus sign. Words, such as "Same every month", still wrap. */}
      <span className={cn(FIGURE, 'text-[clamp(0.875rem,13cqi,1.75rem)]', /^[-+]?£/.test(value) && 'whitespace-nowrap', tone)}>{value}</span>
      <span className={cn('text-xs', positive ? 'font-medium text-positive' : 'text-muted-foreground')}>{detail}</span>
    </div>
  );
}

/** The chosen and the other choices in a row of them. */
export const SEG_ON = 'bg-primary text-primary-foreground';
export const SEG_OFF = 'text-muted-foreground [@media(hover:hover)_and_(pointer:fine)]:hover:text-foreground';

/** One choice in a row of them; wrap the row in SEG_BOX or SEG_BAR. */
export const Seg = ({ on, onClick, children }: { on: boolean; onClick: () => void; children: ReactNode }) => (
  <button
    type="button"
    aria-pressed={on}
    onClick={onClick}
    className={cn(
      'min-h-11 rounded-full px-4 text-sm font-medium transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
      on ? SEG_ON : SEG_OFF,
    )}
  >
    {children}
  </button>
);

/** The pressable face of a row in a card. End it with a chevron: down when it opens here, right when it leads to a card or a page. */
export const ROW = 'flex min-h-14 w-full min-w-0 items-center gap-3 rounded-lg py-3 text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring';

/** A row that opens in place, the one way a list opens in Finance. Goes in a `ul`; every row opens and closes by itself, so nothing moves under the finger. */
export function OpenRow({ open, onToggle, face, children }: { open: boolean; onToggle: () => void; face: ReactNode; children: ReactNode }) {
  const id = useId();
  return (
    <li className="border-t border-border first:border-t-0">
      <button type="button" aria-expanded={open} aria-controls={open ? id : undefined} onClick={onToggle} className={ROW}>
        <span className="min-w-0 flex-1">{face}</span>
        <ChevronDown aria-hidden="true" className={cn('h-4 w-4 shrink-0 text-muted-foreground transition-transform duration-150 motion-reduce:transition-none', open && 'rotate-180')} />
      </button>
      {open && <div id={id} className="mb-4 min-w-0 rounded-xl bg-well p-3 sm:p-4">{children}</div>}
    </li>
  );
}
