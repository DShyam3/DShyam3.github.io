import { useEffect, useRef, type ReactNode } from 'react';
import { ChevronDown } from '@/components/ui/icons';
import { DotMatrixText } from '@/components/dot-matrix/DotMatrixText';
import { cn } from '@/lib/utils';

interface FoldProps {
  id: string;
  title: string;
  /** What the owner would open it to learn, in a few words. */
  note?: string | false;
  /** Something is wrong inside: the note says so in red and the section opens. */
  alert?: boolean;
  /** Opened by an address that already asks for something inside. */
  wanted?: boolean;
  children: ReactNode;
}

/** A section of the page folded to its name and one line until it is wanted. */
export function Fold({ id, title, note, alert = false, wanted = false, children }: FoldProps) {
  const fold = useRef<HTMLDetailsElement>(null);
  const opens = alert || wanted;
  // The element keeps its own open state, so closing it is never undone by a refresh.
  useEffect(() => {
    if (opens && fold.current) fold.current.open = true;
  }, [opens]);

  return (
    <details ref={fold} id={id} className="group/fold min-w-0 rounded-2xl bg-card shadow-card">
      <summary className="flex min-h-14 cursor-pointer list-none items-center gap-3 rounded-2xl px-4 py-3 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring sm:px-6 [&::-webkit-details-marker]:hidden">
        <div className="flex min-w-0 grow flex-wrap items-center justify-between gap-x-3 gap-y-1">
          <h2 className="text-[1.4rem] leading-none"><DotMatrixText text={title} size="sm" /></h2>
          {note && <span className={cn('font-mono text-xs tabular-nums', alert ? 'text-destructive' : 'text-muted-foreground')}>{note}</span>}
        </div>
        <ChevronDown aria-hidden="true" className="h-4 w-4 shrink-0 text-muted-foreground group-open/fold:rotate-180" />
      </summary>
      <div className="space-y-4 px-4 pb-4 sm:px-6 sm:pb-6">{children}</div>
    </details>
  );
}
