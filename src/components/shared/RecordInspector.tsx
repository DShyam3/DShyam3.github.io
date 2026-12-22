import type { ReactNode } from 'react';
import { ArrowUpRight } from 'lucide-react';
import { Dialog, DialogDescription, DialogHeader, DialogTitle, DialogTrigger } from '@/components/ui/dialog';
import { PillCardContent } from '@/components/ui/pill-card';

/** A small card that opens into a bigger one with the details. */
export function RecordInspector({ title, subtitle, value, leading, children, onInspect }: {
  title: string;
  subtitle: string;
  value: string;
  /** A mark drawn before the title on the card, such as a logo. */
  leading?: ReactNode;
  children: ReactNode;
  onInspect?: () => void;
}) {
  return (
    <Dialog onOpenChange={(open) => { if (open) onInspect?.(); }}>
      <DialogTrigger asChild>
        <button type="button" className="flex min-w-0 flex-col gap-4 rounded-2xl bg-card p-5 text-left shadow-card focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring [@media(hover:hover)_and_(pointer:fine)]:hover:shadow-card-hover">
          <span className="flex items-start justify-between gap-3">
            <span className="flex min-w-0 items-start gap-3">
              {leading}
              <span className="min-w-0"><span className="block font-medium break-words">{title}</span><span className="mt-1 block text-xs text-muted-foreground">{subtitle}</span></span>
            </span>
            <ArrowUpRight className="h-4 w-4 shrink-0 text-muted-foreground" aria-hidden="true" />
          </span>
          <span className="block break-words text-2xl font-medium tracking-tight tabular-nums">{value}</span>
        </button>
      </DialogTrigger>
      <PillCardContent className="sm:max-w-2xl" bodyClassName="gap-6">
        <DialogHeader>
          <DialogTitle className="break-words">{title}</DialogTitle>
          <DialogDescription>{subtitle}</DialogDescription>
        </DialogHeader>
        <div className="rounded-xl bg-well p-5">
          <p className="text-xs text-muted-foreground">Current balance</p>
          <p className="mt-1 break-words text-3xl font-medium tracking-tight tabular-nums">{value}</p>
        </div>
        <div className="space-y-6 min-w-0">{children}</div>
      </PillCardContent>
    </Dialog>
  );
}
