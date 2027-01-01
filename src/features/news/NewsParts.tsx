import type { ReactNode } from 'react';
import { ChevronDown } from '@/components/ui/icons';
import { DotMatrixText } from '@/components/dot-matrix/DotMatrixText';
import { Button } from '@/components/ui/button';
import { InfoTip } from '@/components/ui/info-tip';
import { Skeleton } from '@/components/ui/skeleton';
import { cn } from '@/lib/utils';
import { LICENCE_LABELS, licenceName, type LicenceKind } from './ai-catalogue';

/** The pieces every News section is built from. */

export interface SectionFold {
  open: boolean;
  onToggle: () => void;
}

export function NewsSection({ id, title, caption, info, actions, fold, note, children }: {
  id: string;
  title: string;
  caption?: ReactNode;
  info?: ReactNode;
  actions?: ReactNode;
  /** Opens from one line; `note` says on it what is inside, and is left out while loading. */
  fold?: SectionFold;
  note?: ReactNode;
  children: ReactNode;
}) {
  const tip = info && <InfoTip title={title.charAt(0) + title.slice(1).toLowerCase()}>{info}</InfoTip>;

  if (fold) {
    return (
      <section aria-labelledby={id} className="min-w-0 rounded-2xl bg-card shadow-card">
        <div className="flex items-center">
          <h2 className="min-w-0 flex-1">
            <button
              type="button"
              aria-expanded={fold.open}
              aria-controls={fold.open ? `${id}-body` : undefined}
              onClick={fold.onToggle}
              className="flex min-h-11 w-full flex-wrap items-center gap-x-3 gap-y-1 rounded-2xl p-4 text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring sm:px-6"
            >
              <span id={id}><DotMatrixText text={title} size="xs" /></span>
              <span className="ml-auto flex min-w-0 max-w-full items-center gap-2">
                <span className="min-w-0 truncate text-sm text-muted-foreground">{note ?? 'Loading…'}</span>
                <ChevronDown aria-hidden="true" className={cn('h-4 w-4 shrink-0 text-muted-foreground transition-transform duration-150 motion-reduce:transition-none', fold.open && 'rotate-180')} />
              </span>
            </button>
          </h2>
          {fold.open && tip && <div className="flex shrink-0 pr-4 sm:pr-6">{tip}</div>}
        </div>
        {fold.open && (
          <div id={`${id}-body`} className="space-y-4 px-4 pb-4 sm:px-6 sm:pb-6">
            {actions}
            {children}
          </div>
        )}
      </section>
    );
  }

  return (
    <section aria-labelledby={id} className="min-w-0 space-y-4 rounded-2xl bg-card shadow-card p-4 sm:p-6">
      <div className="flex flex-wrap items-start justify-between gap-x-3 gap-y-2">
        <div className="min-w-0 grow basis-60 space-y-1">
          <div className="flex items-center gap-2">
            <h2 id={id} className="leading-none"><DotMatrixText text={title} size="sm" /></h2>
            {tip}
          </div>
          {caption && <p className="text-xs text-muted-foreground">{caption}</p>}
        </div>
        {actions}
      </div>
      {children}
    </section>
  );
}

/** A fold line's word for a read that failed, so a closed part never hides it. */
export const NoteFailed = ({ what }: { what: string }) => <span className="text-destructive">Could not load {what}</span>;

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
