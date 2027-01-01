import { Info } from '@/components/ui/icons';
import type { ReactNode } from 'react';
import { ResponsivePopover } from '@/components/ui/responsive-popover';
import { cn } from '@/lib/utils';

/**
 * The explanation behind a heading or figure, on demand. A page shows labels
 * and numbers; how a figure is worked out, where data comes from and what the
 * buttons do sit behind this ⓘ, opened by click or tap (a drawer on a phone),
 * never by hover alone.
 */
export function InfoTip({
  title,
  children,
  className,
  align = 'start',
}: {
  title: string;
  children: ReactNode;
  className?: string;
  align?: 'start' | 'end';
}) {
  return (
    <ResponsivePopover
      title={title}
      label={`About ${title}`}
      align={align}
      trigger={
        <button
          type="button"
          aria-label={`About ${title}`}
          className={cn(
            'ui-hit-area relative inline-flex size-6 shrink-0 items-center justify-center rounded-full text-muted-foreground transition-colors duration-150 ease-out hover:bg-secondary hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 ring-offset-background',
            className,
          )}
        >
          <Info className="size-4" aria-hidden="true" />
        </button>
      }
    >
      <div className="space-y-2 text-sm leading-relaxed text-muted-foreground">{children}</div>
    </ResponsivePopover>
  );
}
