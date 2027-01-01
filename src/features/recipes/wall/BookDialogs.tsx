import { useState, type FormEvent, type ReactElement } from 'react';
import { matchesWords } from '@/collections/record-search';
import { PillSwitch } from '@/components/shared/PillSwitch';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogTrigger } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import type { BookRow } from '@/features/books/books';
import type { RecipeBook } from './cookbook-wall';

const COLORS = [
  { key: 'sage', label: 'Sage' },
  { key: 'sky', label: 'Sky' },
  { key: 'lavender', label: 'Lavender' },
  { key: 'peach', label: 'Peach' },
  { key: 'rose', label: 'Rose' },
];

/** The name and colour of a book of the owner's own. */
function OwnBookForm({ book, save }: { book?: RecipeBook; save: (values: { name: string; color: string }) => Promise<boolean> }) {
  const [name, setName] = useState(book?.name ?? '');
  const [color, setColor] = useState(book?.color ?? 'sage');
  const [saving, setSaving] = useState(false);
  const submit = async (event: FormEvent) => {
    event.preventDefault();
    setSaving(true);
    await save({ name: name.trim(), color });
    setSaving(false);
  };
  return (
    <form onSubmit={submit} className="space-y-4">
      <div className="space-y-2">
        <Label htmlFor="cookbook-name">Name</Label>
        <Input id="cookbook-name" value={name} maxLength={80} required onChange={(event) => setName(event.target.value)} />
      </div>
      <div className="space-y-2">
        <Label htmlFor="cookbook-color">Colour</Label>
        <Select value={color} onValueChange={setColor}>
          <SelectTrigger id="cookbook-color" className="h-11"><SelectValue /></SelectTrigger>
          <SelectContent>
            {COLORS.map(({ key, label }) => (
              <SelectItem key={key} value={key}>
                <span className="flex items-center gap-2">
                  <span aria-hidden="true" className="size-4 rounded-full" style={{ background: `hsl(var(--${key}))` }} />
                  {label}
                </span>
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>
      <Button type="submit" className="min-h-11 w-full" disabled={saving || !name.trim()}>Save</Button>
    </form>
  );
}

export function EditBookDialog({ book, trigger, onSave }: {
  book: RecipeBook;
  trigger: ReactElement;
  onSave: (values: { name: string; color: string }) => Promise<boolean>;
}) {
  const [open, setOpen] = useState(false);
  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>{trigger}</DialogTrigger>
      <DialogContent aria-describedby={undefined}>
        <DialogHeader><DialogTitle>Edit book</DialogTitle></DialogHeader>
        <OwnBookForm book={book} save={async (values) => {
          const saved = await onSave(values);
          if (saved) setOpen(false);
          return saved;
        }} />
      </DialogContent>
    </Dialog>
  );
}

const FROM = [{ key: 'books', label: 'From Books' }, { key: 'own', label: 'My own' }] as const;

export function AddBookDialog({ trigger, books, state, onAdd }: {
  trigger: ReactElement;
  /** Books records not on the wall yet. */
  books: BookRow[];
  state: 'loading' | 'failed' | 'ready';
  onAdd: (book: RecipeBook) => Promise<boolean>;
}) {
  const [open, setOpen] = useState(false);
  const [from, setFrom] = useState<(typeof FROM)[number]['key']>('books');
  const [search, setSearch] = useState('');
  const [id, setId] = useState('');
  const [saving, setSaving] = useState(false);
  const found = (search.trim() ? books.filter((book) => matchesWords(book, ['title', 'author'], search)) : [...books])
    .sort((a, b) => a.title.localeCompare(b.title));
  const add = async (book: Omit<RecipeBook, 'id'>) => {
    setSaving(true);
    const added = await onAdd({ id, ...book });
    setSaving(false);
    if (added) setOpen(false);
    return added;
  };
  return (
    <Dialog open={open} onOpenChange={(next) => {
      if (next) { setId(crypto.randomUUID()); setSearch(''); }
      setOpen(next);
    }}>
      <DialogTrigger asChild>{trigger}</DialogTrigger>
      <DialogContent aria-describedby={undefined}>
        <DialogHeader><DialogTitle>Add a book</DialogTitle></DialogHeader>
        <PillSwitch label="Kind of book" options={FROM} value={from} onChange={setFrom} />
        {from === 'own' ? (
          <OwnBookForm save={(values) => add({ ...values, book_id: null })} />
        ) : (
          <>
            <Input type="search" aria-label="Search books" placeholder="Search" value={search} onChange={(event) => setSearch(event.target.value)} />
            <ul>
              {found.map((book) => (
                <li key={book.id}>
                  <Button
                    variant="ghost"
                    className="h-auto min-h-11 w-full justify-start whitespace-normal text-left [overflow-wrap:anywhere]"
                    disabled={saving}
                    onClick={() => void add({ name: book.title.slice(0, 80), color: 'sage', book_id: book.id })}
                  >
                    <span className="min-w-0">{book.title} <span className="text-muted-foreground">{book.author}</span></span>
                  </Button>
                </li>
              ))}
            </ul>
            {!found.length && <p className="text-sm text-muted-foreground">{state === 'loading' ? 'Loading your books…' : state === 'failed' ? 'Could not load your books.' : 'No books to add.'}</p>}
          </>
        )}
      </DialogContent>
    </Dialog>
  );
}
