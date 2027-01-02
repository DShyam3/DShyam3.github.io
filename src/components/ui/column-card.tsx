import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { CellColumn } from '@/components/ui/cells';
import { cn } from '@/lib/utils';

/** A few named columns, each with its amount on top; the highest is in ink. */
export function ColumnCard({ title, unit, names, short = names, values, format, spoken, none }: {
  title: string;
  unit: string;
  names: readonly string[];
  short?: readonly string[];
  /** Null: nothing is known, which is not nought. */
  values: readonly (number | null)[];
  format: (value: number) => string;
  spoken: (value: number, index: number) => string;
  none?: string;
}) {
  const high = Math.max(...values.map((value) => value ?? 0), 1);
  // A year of months: narrow gaps, and one letter each where three would touch.
  const many = values.length > 7;
  return (
    <Card className="surface-card">
      <CardHeader>
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <CardTitle className="text-base">{title}</CardTitle>
          <span className="text-xs text-muted-foreground">{unit}</span>
        </div>
      </CardHeader>
      <CardContent className="[container-type:inline-size]">
        <ul className={cn('flex', many ? 'gap-1' : 'gap-2 sm:gap-4')}>
          {values.map((value, i) => {
            const most = value === high;
            return (
              <li key={names[i]} className="min-w-0 flex-1 text-center text-xs tabular-nums">
                <span className="sr-only">{names[i]}: {value === null ? none : spoken(value, i)}</span>
                <span aria-hidden="true" className="relative mt-4 block h-32 border-b border-border">
                  {value !== null && <CellColumn value={value} high={high} index={i} className={most ? 'bg-ribbon' : 'bg-chart-4 dark:opacity-50'} />}
                  <span
                    className={cn('absolute inset-x-0 leading-4', most ? 'font-semibold text-foreground' : 'text-muted-foreground', value !== null && 'whitespace-nowrap')}
                    style={{ bottom: `calc(${((value ?? 0) / high) * 100}% + 4px)` }}
                  >
                    {value === null ? none : value > 0 && <span className="bg-card sm:px-1">{format(value)}</span>}
                  </span>
                </span>
                <span aria-hidden="true" className={cn('block pt-2 tracking-tighter sm:tracking-normal', most ? 'font-semibold text-foreground' : 'text-muted-foreground')}>
                  {many ? <>{short[i][0]}<span className="hidden [@container(min-width:20rem)]:inline">{short[i].slice(1)}</span></> : short[i]}
                </span>
              </li>
            );
          })}
        </ul>
      </CardContent>
    </Card>
  );
}
