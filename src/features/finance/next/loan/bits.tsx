import type { ReactNode } from 'react';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { cn } from '@/lib/utils';

/** A quiet button: a small pill inside a row's box, or beside a card's heading. */
export const QUIET = 't-press inline-flex min-h-11 items-center rounded-full bg-card px-4 text-sm font-medium transition-colors duration-150 [@media(hover:hover)_and_(pointer:fine)]:hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring';

/** After a figure worked out rather than recorded. */
export const Est = () => <small className="text-xs font-normal text-muted-foreground"> est.</small>;

/** The page: one column, two from the width Budgets splits at, and more room for the picture on a wide screen. */
export const PAGE = 'grid grid-cols-1 min-w-0 items-start gap-4 lg:gap-6 [@container(min-width:46rem)]:grid-cols-2 [@container(min-width:88rem)]:grid-cols-[3fr_2fr]';

/** Beside the rows on a screen tall enough for all of it, the picture stays in view while they scroll. */
export const STAYS = '[@media(min-height:52rem)]:[@container(min-width:46rem)]:sticky [@media(min-height:52rem)]:[@container(min-width:46rem)]:top-[calc(var(--toolbar-h,0px)+1rem)]';

/** Two halves of a row's box: one over the other, or side by side where there is room, so a figure is never far from its name. */
export const HALVES = 'grid grid-cols-1 min-w-0 gap-4 [&>*]:min-w-0 [@container(min-width:36rem)]:grid-cols-2 [@container(min-width:36rem)]:gap-8';
/** The second half, ruled off from the first while it sits under it. */
export const SECOND = 'border-t border-border pt-4 [@container(min-width:36rem)]:border-t-0 [@container(min-width:36rem)]:pt-0';

/** The line that says how the loan ends, sized so it never breaks in two. */
export const VERDICT = 'm-0 whitespace-nowrap text-[clamp(1rem,6.25cqi,1.75rem)] font-medium tracking-tight';

/** Smaller in the narrowest boxes, so a name and its amount still share a line. */
export const LINES = 'm-0 flex flex-col gap-2 text-xs [@container(min-width:18rem)]:text-sm';

/** A name and its amount, facing each other. `sum` is what the lines above add up to. */
export function Line({ label, value, sum, less }: { label: ReactNode; value: ReactNode; sum?: boolean; less?: boolean }) {
  return (
    <div className={cn('flex items-baseline justify-between gap-3', sum && 'border-t border-border pt-2 font-bold')}>
      <dt className="min-w-0">{label}</dt>
      <dd className={cn('m-0 shrink-0 whitespace-nowrap tabular-nums', less && 'text-positive')}>{value}</dd>
    </div>
  );
}

export function NumberField({ id, label, value, onChange, className }: { id: string; label: string; value: string; onChange: (v: string) => void; className?: string }) {
  return (
    <div className={cn('flex min-w-0 flex-col justify-end gap-2', className)}>
      <Label htmlFor={id} className="text-xs text-muted-foreground">{label}</Label>
      <Input id={id} inputMode="decimal" value={value} onChange={e => onChange(e.target.value)} className="tabular-nums" />
    </div>
  );
}
