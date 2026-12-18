import { cn } from '@/lib/utils';
import { daysLabel, type CalendarDay, type CalendarMonth } from './leave-model';

const WEEK = ['M', 'T', 'W', 'T', 'F', 'S', 'S'];

const KIND_CLASS: Record<CalendarDay['kind'], string> = {
  free: '',
  leave: 'bg-primary font-bold text-primary-foreground',
  planned: 'border-2 border-dashed border-primary font-bold text-primary',
  half: 'border border-dashed border-primary',
  birthday: 'bg-chart-4 font-bold text-background',
  sick: 'bg-chart-5 font-bold text-background',
};

function dayClass(d: CalendarDay): string {
  return cn(
    'grid h-7 place-items-center rounded-md text-xs tabular-nums',
    KIND_CLASS[d.kind],
    d.kind === 'half' && (d.halfDay === 'pm'
      ? 'bg-gradient-to-r from-transparent from-50% to-primary to-50%'
      : 'bg-gradient-to-l from-transparent from-50% to-primary to-50%'),
    d.kind === 'free' && d.weekend && 'text-muted-foreground',
    d.kind === 'free' && d.around && 'bg-primary/10',
    d.kind === 'free' && d.bank && 'border border-positive bg-positive/15 font-bold text-positive',
    d.today && 'ring-2 ring-foreground',
  );
}

const SWATCHES: { label: string; className: string }[] = [
  { label: 'Leave', className: 'bg-primary' },
  { label: 'Half day', className: 'border border-dashed border-primary bg-gradient-to-r from-transparent from-50% to-primary to-50%' },
  { label: 'Suggested', className: 'border-2 border-dashed border-primary' },
  { label: 'Day off around it', className: 'bg-primary/10' },
  { label: 'Bank holiday', className: 'border border-positive bg-positive/15' },
  { label: 'Birthday day off', className: 'bg-chart-4' },
  { label: 'Sick', className: 'bg-chart-5' },
];

/** The year's months, Monday first. Cells are read-only: each carries its date and what it is. */
export function LeaveCalendar({ months }: { months: CalendarMonth[] }) {
  return (
    <section aria-label="Calendar" className="flex flex-col gap-4 rounded-2xl border border-border bg-card p-4 shadow-sm sm:p-6">
      <ul className="flex flex-wrap gap-x-5 gap-y-2 text-xs text-muted-foreground">
        {SWATCHES.map(s => (
          <li key={s.label} className="flex items-center gap-2">
            <span aria-hidden="true" className={cn('inline-block h-4 w-4 rounded-sm bg-muted', s.className)} />
            {s.label}
          </li>
        ))}
      </ul>
      <div className="grid grid-cols-1 gap-3 min-[420px]:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
        {months.map(m => {
          const yearSuffix = m.boundary ? m.name.match(/\s(\d{4})$/)?.[1] : undefined;
          const heading = yearSuffix ? m.name.slice(0, -(yearSuffix.length + 1)) : m.name;
          return (
          <div
            key={m.name}
            role="group"
            aria-label={m.name}
            className={cn(
              'flex min-w-0 flex-col gap-2 rounded-xl border p-3',
              m.boundary ? 'border-dashed border-border/80 bg-muted/30' : 'border-border',
            )}
          >
            <div className="flex items-center justify-between gap-2">
              <b className={cn('truncate text-sm', m.boundary && 'text-muted-foreground')}>{heading}</b>
              {m.boundary && yearSuffix ? (
                <span className="shrink-0 whitespace-nowrap rounded-full bg-muted px-2 text-xs tabular-nums text-muted-foreground">
                  {yearSuffix}
                </span>
              ) : (
                m.used > 0 && <span className="shrink-0 whitespace-nowrap rounded-full bg-primary/10 px-2 text-xs font-bold text-primary">{daysLabel(m.used)}</span>
              )}
            </div>
            <div aria-hidden="true" className="grid grid-cols-7 gap-1 text-center text-xs text-muted-foreground">
              {WEEK.map((w, i) => <span key={i}>{w}</span>)}
            </div>
            <div className="grid grid-cols-7 gap-1">
              {Array.from({ length: m.pad }, (_, i) => <span key={`p${i}`} aria-hidden="true" />)}
              {m.days.map(d => (
                <span key={d.iso} role="img" aria-label={d.label} title={d.label} className={dayClass(d)}>
                  {d.day}
                </span>
              ))}
            </div>
          </div>
          );
        })}
      </div>
    </section>
  );
}
