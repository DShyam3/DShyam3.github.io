import { useId, type ReactNode } from 'react';
import { ChevronDown } from '@/components/ui/icons';
import { Button } from '@/components/ui/button';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { cn } from '@/lib/utils';
import { SEG_BOX, SEG_OFF, SEG_ON } from '@/components/shared/segments';

/**
 * The pieces of a card that adds or changes something. It asks only what
 * nobody else can say, and keeps the rest under More: DESIGN_SYSTEM.md, Forms in a card.
 */

export const FIELD = 'flex min-w-0 flex-col gap-1 text-xs text-muted-foreground';
export const BOX = 'min-h-11 text-foreground';
export const Field = ({ label, className, children }: { label: string; className?: string; children: ReactNode }) => (
  <label className={cn(FIELD, className)}>{label}{children}</label>
);

const NONE = 'none';

/** The site's own select under a label. `none` is what an empty choice reads as. */
export function PickField({ label, value, none, options, onChange }: {
  label: string;
  value: string | undefined;
  none?: string;
  options: readonly (readonly [value: string, label: string])[];
  onChange: (value: string) => void;
}) {
  const id = useId();
  return (
    <div className={FIELD}>
      <label htmlFor={id}>{label}</label>
      <Select value={value || NONE} onValueChange={next => onChange(next === NONE ? '' : next)}>
        <SelectTrigger id={id} className={BOX}><SelectValue /></SelectTrigger>
        <SelectContent className="max-h-72">
          {none && <SelectItem value={NONE}>{none}</SelectItem>}
          {options.map(([key, text]) => <SelectItem key={key} value={key}>{text}</SelectItem>)}
        </SelectContent>
      </Select>
    </div>
  );
}

/** A few short choices side by side. */
export function Choices<T extends string>({ label, value, options, onChange }: {
  label: string;
  value: T;
  options: readonly (readonly [value: T, label: string])[];
  onChange: (value: T) => void;
}) {
  return (
    <div role="group" aria-label={label} className={SEG_BOX}>
      {options.map(([key, text]) => (
        <button
          key={key} type="button" aria-pressed={value === key} onClick={() => onChange(key)}
          className={cn('min-h-11 flex-auto rounded-full px-1 text-xs font-medium transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring sm:text-sm', value === key ? SEG_ON : SEG_OFF)}
        >
          {text}
        </button>
      ))}
    </div>
  );
}

/** What most people never open. Its row says what is inside, and says so when something in there needs fixing. */
export function More({ title = 'More', value, wrong, children }: { title?: string; value?: ReactNode; wrong?: boolean; children: ReactNode }) {
  return (
    <details className="group">
      <summary className="flex min-h-11 cursor-pointer list-none items-center gap-3 rounded-lg py-2 text-sm font-medium text-muted-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring [&::-webkit-details-marker]:hidden">
        <span className="shrink-0">{title}</span>
        <span aria-live="polite" className={cn('min-w-0 flex-1 text-right font-normal [overflow-wrap:anywhere]', wrong ? 'text-destructive' : 'text-foreground')}>{wrong ? 'Needs fixing' : value}</span>
        <ChevronDown aria-hidden="true" className="size-4 shrink-0 transition-transform duration-150 group-open:rotate-180 motion-reduce:transition-none" />
      </summary>
      <div className="flex flex-col gap-4 pb-2 pt-2">{children}</div>
    </details>
  );
}

export const FormButtons = ({ save, busy, disabled, onCancel }: { save: string; busy?: boolean; disabled?: boolean; onCancel: () => void }) => (
  <div className="flex gap-2">
    <Button type="submit" disabled={disabled || busy} className="flex-1">{busy ? 'Saving' : save}</Button>
    <Button type="button" variant="outline" disabled={busy} onClick={onCancel}>Cancel</Button>
  </div>
);
