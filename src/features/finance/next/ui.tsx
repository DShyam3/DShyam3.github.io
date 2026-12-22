import type { ReactNode } from 'react';
import { cn } from '@/lib/utils';

/** The pieces the finance pages share. */

export const CARD = 'rounded-2xl bg-card shadow-card';
/** A quiet box inside a card. */
export const WELL = 'rounded-xl bg-well';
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

/** One headline figure. Two sit side by side on a phone, so the figure is sized by the page's width. */
export function Tile({ label, value, detail, positive }: { label: string; value: string; detail: ReactNode; positive?: boolean }) {
  return (
    <div className={cn(CARD, 'flex min-w-0 flex-col gap-1 p-4 sm:p-5')}>
      <Label>{label}</Label>
      <span className={cn(FIGURE, 'text-xl [@container(min-width:36rem)]:text-2xl [@container(min-width:60rem)]:text-3xl')}>{value}</span>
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
