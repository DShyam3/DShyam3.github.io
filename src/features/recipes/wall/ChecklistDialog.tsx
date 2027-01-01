import { useState, type ReactElement } from 'react';
import { matchesWords } from '@/collections/record-search';
import { Checkbox } from '@/components/ui/checkbox';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogTrigger } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';

interface ChecklistDialogProps {
  title: string;
  trigger: ReactElement;
  options: { id: string; label: string; checked: boolean }[];
  onChange: (id: string, checked: boolean) => Promise<unknown>;
  empty: string;
}

/** A searchable list of ticks, each saved as it is made. */
export function ChecklistDialog({ title, trigger, options, onChange, empty }: ChecklistDialogProps) {
  const [search, setSearch] = useState('');
  const [saving, setSaving] = useState<string | null>(null);
  const found = search.trim() ? options.filter((option) => matchesWords(option, ['label'], search)) : options;
  return (
    <Dialog onOpenChange={() => setSearch('')}>
      <DialogTrigger asChild>{trigger}</DialogTrigger>
      <DialogContent aria-describedby={undefined}>
        <DialogHeader><DialogTitle>{title}</DialogTitle></DialogHeader>
        <Input type="search" aria-label="Search" placeholder="Search" value={search} onChange={(event) => setSearch(event.target.value)} />
        <ul>
          {found.map((option) => (
            <li key={option.id}>
              <label className="flex min-h-11 cursor-pointer items-center gap-4 text-sm">
                <Checkbox
                  checked={option.checked}
                  aria-busy={saving === option.id}
                  onCheckedChange={async (checked) => {
                    if (saving) return;
                    setSaving(option.id);
                    await onChange(option.id, checked === true);
                    setSaving(null);
                  }}
                />
                <span className="min-w-0 [overflow-wrap:anywhere]">{option.label}</span>
              </label>
            </li>
          ))}
        </ul>
        {!found.length && <p className="text-sm text-muted-foreground">{options.length ? 'Nothing found.' : empty}</p>}
      </DialogContent>
    </Dialog>
  );
}
