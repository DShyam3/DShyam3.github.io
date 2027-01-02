import type { ReactNode } from 'react';
import { ChevronDown } from '@/components/ui/icons';
import { cn } from '@/lib/utils';

/** A part of a page folded to its name and one line until it is wanted. */
export function Fold({ title, line, open, onOpenChange, level, className, children }: {
  title: string;
  line?: string;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** Makes the title a heading, where the part it folds had one. */
  level?: 4;
  className?: string;
  children: ReactNode;
}) {
  return (
    <details
      open={open}
      onToggle={event => { if (event.currentTarget.open !== open) onOpenChange(event.currentTarget.open); }}
      className={cn('group/fold min-w-0', className)}
    >
      <summary aria-expanded={open} className="flex min-h-11 cursor-pointer list-none items-center gap-3 rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring [&::-webkit-details-marker]:hidden">
        <span className="flex min-w-0 grow flex-wrap items-baseline justify-between gap-x-3 gap-y-2">
          <span role={level && 'heading'} aria-level={level} className="text-sm font-bold">{title}</span>
          {line && <span className="min-w-0 break-words text-xs text-muted-foreground tabular-nums">{line}</span>}
        </span>
        <ChevronDown aria-hidden="true" className="size-4 shrink-0 text-muted-foreground group-open/fold:rotate-180" />
      </summary>
      <div className="space-y-4 py-2">{children}</div>
    </details>
  );
}
