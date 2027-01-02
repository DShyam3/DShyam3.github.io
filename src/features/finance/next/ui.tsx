import { useId, type ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { ChevronDown, ChevronRight } from '@/components/ui/icons';
import { cn } from '@/lib/utils';
import { SEG_OFF, SEG_ON } from '@/components/shared/segments';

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

export function Label({ children }: { children: string }) {
  return <span className="text-sm text-muted-foreground">{children}</span>;
}

/** Where something leads: an address, or something to do on this page. Neither, and it is not pressable. */
export interface Leads {
  to?: string;
  /** Handed to the page it opens: words that may not be in an address. */
  state?: unknown;
  onOpen?: () => void;
}

/** A link, a button or plain words, by where it leads. What it holds must be phrasing content. */
export function Press({ to, state, onOpen, plain, className, children }: Leads & {
  /** Worn when it leads nowhere. */
  plain?: string;
  className?: string;
  children: ReactNode;
}) {
  if (to) return <Link to={to} state={state} className={className}>{children}</Link>;
  if (onOpen) return <button type="button" onClick={onOpen} className={className}>{children}</button>;
  return <span className={plain}>{children}</span>;
}

/** The small sign beside a name that leads somewhere. */
export const Leading = ({ className }: { className?: string }) => <ChevronRight aria-hidden="true" className={cn('size-4 shrink-0 text-muted-foreground', className)} />;

/** A heading's own words, leading to what they stand for. Goes inside the heading. */
export function TitleLink({ opens, className, children, ...leads }: Leads & {
  /** Said to a screen reader after the title, where the title alone does not name what opens. */
  opens?: string;
  className?: string;
  children: ReactNode;
}) {
  if (!leads.to && !leads.onOpen) return <>{children}</>;
  return (
    <Press {...leads} className={cn(LINK, 'gap-1 text-left text-base font-bold text-foreground', className)}>
      <span className="min-w-0">{children}</span>{opens && <span className="sr-only">, open {opens}</span>}<Leading />
    </Press>
  );
}

/** One headline figure, sized by the tile it is in: -£100,000.00 stays on one line however many tiles share a row. */
export function Tile({ label, value, detail, positive, tone, ink, ...leads }: Leads & {
  label: string;
  value: string;
  detail: ReactNode;
  positive?: boolean;
  tone?: string;
  /** Fills the tile, as a background class: `bg-positive`, `bg-chart-2`, `bg-chart-4` or `bg-chart-5`. Words turn to paper, which reads on those four by day and night; `positive` and `tone` are for a plain tile. */
  ink?: string;
}) {
  const box = cn(CARD, 'flex min-w-0 flex-col gap-1 p-4 [container-type:inline-size] sm:p-6', ink && 'text-card [--muted-foreground:var(--card)]', ink);
  return (
    <Press {...leads} plain={box} className={cn(box, 'text-left transition-shadow duration-150 [@media(hover:hover)_and_(pointer:fine)]:hover:shadow-raised focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring', ink && 'focus-visible:ring-offset-2 focus-visible:ring-offset-background')}>
      <span className="flex items-center justify-between gap-1"><Label>{label}</Label>{(leads.to || leads.onOpen) && <Leading />}</span>
      {/* A browser may break a line after a minus sign. Words, such as "Same every month", still wrap. */}
      <span className={cn(FIGURE, 'text-[clamp(0.875rem,13cqi,1.75rem)]', /^[-+]?£/.test(value) && 'whitespace-nowrap', tone)}>{value}</span>
      <span className={cn('text-xs', positive && !ink ? 'font-medium text-positive' : 'text-muted-foreground')}>{detail}</span>
    </Press>
  );
}

export type Figure = Leads & {
  label: string;
  value: string;
  detail: ReactNode;
  positive?: boolean;
  /** Set where the figure chooses what the picture under it draws. */
  on?: boolean;
};

/** Figures side by side, cut by hairlines: the top of a card. The one the picture under them draws is marked. */
export function FigureStrip({ label, figures }: { label: string; figures: readonly Figure[] }) {
  return (
    <div role="group" aria-label={label} className="grid grid-cols-2 gap-px border-b border-border bg-border [@container(min-width:56rem)]:grid-cols-4">
      {figures.map(({ label: name, value, detail, positive, on, ...leads }) => {
        const words = (
          <>
            <span className="flex items-center justify-between gap-1"><Label>{name}</Label>{on === undefined && (leads.to || leads.onOpen) && <Leading />}</span>
            <span className={cn(FIGURE, 'text-[clamp(0.875rem,13cqi,1.75rem)]', /^[-+]?£/.test(value) && 'whitespace-nowrap')}>{value}</span>
            <span className={cn('text-xs', positive ? 'font-medium text-positive' : 'text-muted-foreground')}>{detail}</span>
          </>
        );
        const box = 'flex min-w-0 flex-col gap-1 bg-card p-4 [container-type:inline-size] sm:px-6';
        const press = cn(box, 'text-left transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring [@media(hover:hover)_and_(pointer:fine)]:hover:bg-well');
        return on === undefined
          ? <Press key={name} {...leads} plain={box} className={press}>{words}</Press>
          : <button key={name} type="button" aria-pressed={on} onClick={leads.onOpen} className={cn(press, on && 'bg-well shadow-[inset_0_3px_0_hsl(var(--ribbon))]')}>{words}</button>;
      })}
    </div>
  );
}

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

/** What a folded part says of itself on its one line: a name, a few words and a figure. `id` is where a link to it lands. */
export const LineFace = ({ id, name, note, figure }: { id?: string; name: string; note?: ReactNode; figure?: ReactNode }) => (
  <span className="flex items-center gap-3 text-sm">
    <span className="flex min-w-0 flex-1 flex-col">
      <span id={id} tabIndex={id ? -1 : undefined} className="font-medium outline-none">{name}</span>
      {note && <span className="text-xs text-muted-foreground">{note}</span>}
    </span>
    {figure && <b className="shrink-0 tabular-nums">{figure}</b>}
  </span>
);

/** A row that opens in place, the one way a list opens in Finance. Goes in a `ul`; every row opens and closes by itself, so nothing moves under the finger. */
export function OpenRow({ open, onToggle, face, plain, children }: {
  open: boolean;
  onToggle: () => void;
  face: ReactNode;
  /** For a whole part of a page, which takes the card's own width rather than a box in it. */
  plain?: boolean;
  children: ReactNode;
}) {
  const id = useId();
  return (
    <li className="border-t border-border first:border-t-0">
      <button type="button" aria-expanded={open} aria-controls={open ? id : undefined} onClick={onToggle} className={ROW}>
        <span className="min-w-0 flex-1">{face}</span>
        <ChevronDown aria-hidden="true" className={cn('h-4 w-4 shrink-0 text-muted-foreground transition-transform duration-150 motion-reduce:transition-none', open && 'rotate-180')} />
      </button>
      {open && <div id={id} className={cn('mb-4 min-w-0', !plain && 'rounded-xl bg-well p-3 sm:p-4')}>{children}</div>}
    </li>
  );
}
