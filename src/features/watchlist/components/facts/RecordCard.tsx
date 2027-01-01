import { Trophy } from '@/components/ui/icons';
import { Card, CardContent } from '@/components/ui/card';
import { TitleLink } from '@/features/watchlist/components/TitleLink';
import type { TitleRef } from '@/features/watchlist/title-ref';
import { cn } from '@/lib/utils';

export const EYEBROW = 'font-mono text-xs font-medium text-muted-foreground';

/** One superlative, poster first, figure loud. */
export function RecordCard({
  label,
  item,
  icon: Icon,
  title,
  imageUrl,
  figure,
  unit,
  detail,
}: {
  label: string;
  item: TitleRef;
  icon: typeof Trophy;
  title: string;
  imageUrl?: string;
  figure: string;
  unit?: string;
  detail?: string;
}) {
  return (
    <Card className="surface-card relative overflow-hidden">
      {imageUrl ? (
        <img
          src={imageUrl}
          alt=""
          aria-hidden="true"
          className="pointer-events-none absolute inset-y-0 right-0 h-full w-3/5 scale-110 object-cover opacity-20 blur-md [mask-image:linear-gradient(to_left,black,transparent)] dark:opacity-30"
        />
      ) : null}
      <CardContent className="relative flex items-center gap-4 p-4 sm:gap-6 sm:p-6">
        {imageUrl ? (
          <img
            src={imageUrl}
            alt=""
            className="aspect-[2/3] w-20 shrink-0 rounded-sm border border-border/60 bg-muted object-cover shadow-md sm:w-24"
          />
        ) : (
          <span className="flex aspect-[2/3] w-20 shrink-0 items-center justify-center rounded-sm bg-muted sm:w-24">
            <Icon className="h-6 w-6 text-muted-foreground" aria-hidden="true" />
          </span>
        )}
        <div className="min-w-0 flex-1 space-y-2">
          <p className={cn(EYEBROW, 'flex items-center gap-2')}>
            <Icon className="h-4 w-4 shrink-0 text-primary" aria-hidden="true" />
            {label}
          </p>
          <p className="text-lg font-semibold leading-snug text-foreground [overflow-wrap:anywhere]">
            <TitleLink item={item}>{title}</TitleLink>
          </p>
          <p className="flex flex-wrap items-baseline gap-x-2">
            <span className="font-matrix text-4xl font-black leading-none tabular-nums text-primary">{figure}</span>
            {unit ? <span className="font-mono text-sm text-muted-foreground">{unit}</span> : null}
          </p>
          {detail ? (
            <p className="font-mono text-xs tabular-nums text-muted-foreground">{detail}</p>
          ) : null}
        </div>
      </CardContent>
    </Card>
  );
}
