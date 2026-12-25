import { useMemo, useState } from 'react';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { type LabelCount } from '@/features/watchlist/cool-facts';
import { cn } from '@/lib/utils';

export function DecadesChartCard({ rows }: { rows: LabelCount[] }) {
  const chronological = useMemo(
    () => [...rows].sort((a, b) => a.label.localeCompare(b.label)),
    [rows],
  );
  const maxCount = Math.max(...rows.map((r) => r.count), 1);
  const totalCount = useMemo(() => rows.reduce((sum, r) => sum + r.count, 0), [rows]);
  const peakDecade = rows.reduce((best, r) => (r.count > best.count ? r : best), rows[0]);
  const [activeDecade, setActiveDecade] = useState<string | null>(null);
  const focused = activeDecade ? chronological.find((r) => r.label === activeDecade) ?? null : null;
  const maxBarPx = 144;

  return (
    <Card className="surface-card col-span-full">
      <CardHeader>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <CardTitle className="text-base">Release decades</CardTitle>
          {focused ? (
            <span className="inline-flex min-h-6 items-center rounded-full border border-primary/40 bg-primary/10 px-3 font-mono text-xs tabular-nums text-foreground">
              {focused.label}: {focused.count} title{focused.count === 1 ? '' : 's'}
              {totalCount > 0 ? ` · ${Math.round((focused.count / totalCount) * 100)}%` : ''}
            </span>
          ) : peakDecade && peakDecade.count > 0 ? (
            <span className="inline-flex min-h-6 items-center rounded-full border border-border/60 bg-secondary/60 px-3 font-mono text-xs tabular-nums text-foreground">
              Peak: {peakDecade.label} · {peakDecade.count}
            </span>
          ) : null}
        </div>
      </CardHeader>
      <CardContent>
        {rows.length === 0 ? (
          <p className="text-xs text-muted-foreground">No watched data yet.</p>
        ) : (
          <>
            <div className="relative h-48">
              {/* Quiet horizontal reference rules behind the columns */}
              <div
                aria-hidden="true"
                className="pointer-events-none absolute inset-x-0 bottom-0 top-6 flex flex-col justify-between"
              >
                <div className="border-t border-dashed border-border/40" />
                <div className="border-t border-dashed border-border/40" />
                <div className="border-t border-dashed border-border/40" />
                <div />
              </div>
              <div
                className="relative flex h-full items-end gap-2 sm:gap-4"
                role="group"
                aria-label="Watched titles by release decade"
              >
                {chronological.map((row) => {
                  const isPeak = row.count === maxCount && row.count > 0;
                  const isSelected = activeDecade === row.label;
                  const barPx =
                    row.count > 0 ? Math.max(6, Math.round((row.count / maxCount) * maxBarPx)) : 2;
                  const share = totalCount > 0 ? Math.round((row.count / totalCount) * 100) : 0;
                  return (
                    <button
                      key={row.label}
                      type="button"
                      onClick={() => setActiveDecade(isSelected ? null : row.label)}
                      aria-pressed={isSelected}
                      aria-label={`${row.label}: ${row.count} title${row.count === 1 ? '' : 's'} (${share}%)`}
                      className="group flex h-full !min-w-0 flex-1 flex-col items-center justify-end gap-1 rounded-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                    >
                      <span
                        aria-hidden="true"
                        className={cn(
                          'font-mono text-xs leading-none tabular-nums transition-colors duration-200 motion-reduce:transition-none',
                          isPeak || isSelected
                            ? 'font-bold text-primary'
                            : 'text-muted-foreground [@media(hover:hover)_and_(pointer:fine)]:group-hover:text-foreground',
                        )}
                      >
                        {row.count}
                      </span>
                      <div
                        aria-hidden="true"
                        className={cn(
                          'w-full max-w-12 rounded-t-sm transition-colors duration-200 motion-reduce:transition-none',
                          isPeak || isSelected
                            ? 'bg-primary'
                            : 'bg-primary/40 [@media(hover:hover)_and_(pointer:fine)]:group-hover:bg-primary/70',
                        )}
                        style={{ height: `${barPx}px` }}
                      />
                    </button>
                  );
                })}
              </div>
            </div>
            <div className="flex gap-2 border-t border-border/70 pt-2 sm:gap-4" aria-hidden="true">
              {chronological.map((row) => {
                const isPeak = row.count === maxCount && row.count > 0;
                const isSelected = activeDecade === row.label;
                return (
                  <span
                    key={row.label}
                    className={cn(
                      'min-w-0 flex-1 text-center font-mono text-xs',
                      isPeak || isSelected
                        ? 'font-semibold text-foreground'
                        : 'text-muted-foreground',
                    )}
                  >
                    <span className="sm:hidden">’{row.label.slice(2)}</span>
                    <span className="hidden sm:inline">{row.label}</span>
                  </span>
                );
              })}
            </div>
            {/* The box is hidden, not the table: a table ignores the 1px width and widens the page. */}
            <div className="sr-only">
              <table>
                <caption>Watched titles by release decade</caption>
                <thead>
                  <tr>
                    <th>Decade</th>
                    <th>Titles</th>
                  </tr>
                </thead>
                <tbody>
                  {chronological.map((row) => (
                    <tr key={row.label}>
                      <td>{row.label}</td>
                      <td>{row.count}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </>
        )}
      </CardContent>
    </Card>
  );
}
