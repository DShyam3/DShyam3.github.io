import type { ReactNode } from 'react';
import { DotMatrixText } from '@/components/dot-matrix/DotMatrixText';
import { Button } from '@/components/ui/button';
import { InfoTip } from '@/components/ui/info-tip';
import { Skeleton } from '@/components/ui/skeleton';
import { LICENCE_LABELS, licenceName, type LicenceKind } from './ai-catalogue';

/** The pieces every News section is built from. */

export function NewsSection({ id, title, caption, info, actions, children }: {
  id: string;
  title: string;
  caption?: ReactNode;
  info?: ReactNode;
  actions?: ReactNode;
  children: ReactNode;
}) {
  return (
    <section aria-labelledby={id} className="min-w-0 space-y-4 rounded-2xl bg-card shadow-card p-4 sm:p-6">
      <div className="flex flex-wrap items-start justify-between gap-x-3 gap-y-2">
        <div className="min-w-0 grow basis-60 space-y-1">
          <div className="flex items-center gap-2">
            {/* The heading is the size it draws, so the type scale reads true. */}
            <h2 id={id} className="text-[1.4rem] leading-none"><DotMatrixText text={title} size="sm" /></h2>
            {info && <InfoTip title={title.charAt(0) + title.slice(1).toLowerCase()}>{info}</InfoTip>}
          </div>
          {caption && <p className="text-sm text-muted-foreground">{caption}</p>}
        </div>
        {actions}
      </div>
      {children}
    </section>
  );
}

export function LicenceChip({ kind, licence }: { kind: LicenceKind; licence: string | null }) {
  const name = licenceName(licence, kind);
  return (
    <span
      className="inline-flex min-h-5 max-w-full items-center gap-1 rounded-full border border-border/70 px-2 text-xs"
      title={name}
    >
      <span className="shrink-0 whitespace-nowrap font-medium">{LICENCE_LABELS[kind]}</span>
      {kind !== 'closed' && <span className="min-w-0 truncate text-muted-foreground">· {name}</span>}
    </span>
  );
}

export function ShowMore({ shown, total, onMore, noun }: { shown: number; total: number; onMore: () => void; noun: string }) {
  if (shown >= total) return null;
  return (
    <Button variant="outline" size="sm" onClick={onMore}>
      Show more {noun} ({total - shown} more)
    </Button>
  );
}

export const LoadingRows = ({ rows = 4 }: { rows?: number }) => (
  <div className="space-y-2" aria-hidden="true">
    {Array.from({ length: rows }, (_, i) => <Skeleton key={i} className="h-12 w-full rounded-lg" />)}
  </div>
);

/** Shown in place of a section's rows, so a failed read never passes for an empty list. */
export const LoadFailed = ({ what }: { what: string }) => <Empty>Could not load {what}.</Empty>;

export const Empty = ({ children }: { children: ReactNode }) => (
  <p className="rounded-lg bg-muted/30 px-4 py-6 text-center text-sm text-muted-foreground">{children}</p>
);
