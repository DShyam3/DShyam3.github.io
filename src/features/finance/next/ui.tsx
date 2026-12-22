import type { ReactNode } from 'react';
import { DotMatrixText } from '@/components/dot-matrix/DotMatrixText';
import { cn } from '@/lib/utils';

/** The pieces the redesigned finance pages share. */

export const CARD = 'rounded-2xl border border-border bg-card shadow-sm';
export const LINK = 'inline-flex min-h-11 items-center rounded-lg text-sm font-bold text-primary underline-offset-4 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring';

export function Label({ children }: { children: string }) {
  return <DotMatrixText text={children.toUpperCase()} size="xs" />;
}

/** One headline figure. Two sit side by side on a phone, so the figure is sized by the page's width. */
export function Tile({ label, value, detail, positive }: { label: string; value: string; detail: ReactNode; positive?: boolean }) {
  return (
    <div className={cn(CARD, 'flex min-w-0 flex-col gap-2 p-4 sm:p-5')}>
      <Label>{label}</Label>
      <span className="break-words text-xl font-bold tracking-tight [@container(min-width:36rem)]:text-2xl [@container(min-width:60rem)]:text-3xl">{value}</span>
      <span className={cn('text-xs', positive ? 'font-bold text-positive' : 'text-muted-foreground')}>{detail}</span>
    </div>
  );
}

/** One choice in a row of them; wrap the row in a rounded muted box. */
export const Seg = ({ on, onClick, children }: { on: boolean; onClick: () => void; children: ReactNode }) => (
  <button
    type="button"
    aria-pressed={on}
    onClick={onClick}
    className={cn(
      'min-h-11 rounded-lg px-4 text-sm font-medium focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
      on ? 'bg-card shadow-sm' : 'text-muted-foreground',
    )}
  >
    {children}
  </button>
);
