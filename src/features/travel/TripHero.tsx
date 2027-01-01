import type { ReactNode } from 'react';

interface Props {
  /** Signed link; undefined while it is being signed, and the space is held. */
  src: string | undefined;
  /** The page's own heading element, so its level and focus do not change. */
  title: ReactNode;
  line: string;
  back: ReactNode;
  action?: ReactNode;
  onError: () => void;
}

/** A trip's picture to both edges of the page card, or of a phone's screen. */
export function TripHero({ src, title, line, back, action, onError }: Props) {
  return <div className="relative isolate mx-[calc(-1*var(--frame-pad))] flex h-80 max-h-[50svh] min-h-fit flex-col justify-between bg-muted">
    {src && <img src={src} alt="" onError={onError} className="absolute inset-0 -z-10 h-full w-full object-cover" />}
    <div className="self-start p-4">{back}</div>
    {/* A strip of the page's paper, so every word keeps 4.5:1 over any picture. */}
    <div className="flex flex-col items-start gap-2 border-t border-border bg-background pb-4 pt-4 pl-[max(var(--frame-pad),env(safe-area-inset-left))] pr-[max(var(--frame-pad),env(safe-area-inset-right))]">
      {title}
      <p className="text-sm text-foreground">{line}</p>
      {action}
    </div>
  </div>;
}
