import type { ReactNode } from 'react';
import { ChevronRight } from '@/components/ui/icons';
import { Dialog, DialogContent, DialogTitle } from '@/components/ui/dialog';
import { cn } from '@/lib/utils';
import { getFlagUrl } from './useVisitedCountries';

/** The name of a country, city, trip or booking, which opens it. */
export function OpenName({ onOpen, className, children }: { onOpen: () => void; className?: string; children: ReactNode }) {
  return <button type="button" onClick={onOpen} className={cn(
    'rounded-sm text-left underline underline-offset-4 [overflow-wrap:anywhere] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring [@media(pointer:coarse)]:min-h-11 [@media(pointer:coarse)]:min-w-11',
    className,
  )}>{children}</button>;
}

export interface ListedPlace { key: string; country: string; name: string; detail?: string; onOpen: () => void }

/** What a count of cities or countries stands for. */
export function PlacesDialog({ title, places, onClose }: { title: string; places: ListedPlace[]; onClose: () => void }) {
  return <Dialog open onOpenChange={open => { if (!open) onClose(); }}>
    <DialogContent className="max-w-sm" aria-describedby={undefined}>
      <DialogTitle>{title}</DialogTitle>
      <ul className="divide-y divide-border/60">{places.map(({ key, country, name, detail, onOpen }) => <li key={key}>
        <button type="button" onClick={onOpen} className="flex min-h-11 w-full items-center gap-3 rounded-sm py-2 text-left text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring [@media(hover:hover)_and_(pointer:fine)]:hover:bg-accent">
          <img src={getFlagUrl(country)} alt="" width={28} height={19} loading="lazy" className="w-7 shrink-0 rounded-sm" />
          <span className="min-w-0 flex-1 [overflow-wrap:anywhere]">{name}{detail && <span className="block text-xs text-muted-foreground">{detail}</span>}</span>
          <ChevronRight aria-hidden="true" className="size-4 shrink-0 text-muted-foreground" />
        </button>
      </li>)}</ul>
    </DialogContent>
  </Dialog>;
}
