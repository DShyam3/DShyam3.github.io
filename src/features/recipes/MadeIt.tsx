import { useRef, useState, type FormEvent, type MouseEvent } from 'react';
import { Check, Star, Trash2 } from '@/components/ui/icons';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { useDeleteConfirm } from '@/hooks/useDeleteConfirm';
import { toISODate } from '@/lib/finance/dates';
import { cookDay, latestNote, madeSummary, NEXT_TIME_MAX, type Cook } from './made-it';
import type { useCooks } from './useCooks';

const STARS = [1, 2, 3, 4, 5];

type Cooks = ReturnType<typeof useCooks>;

/** One cook: its date, stars and note, each changed where it stands. */
function CookEntry({ cook, today, cooks, onDelete, onMoved }: {
  cook: Cook;
  today: string;
  cooks: Cooks;
  onDelete: () => void;
  /** Its date changed, so it may be drawn elsewhere. */
  onMoved: () => void;
}) {
  /** The date or note being written, or null while its box is closed. */
  const [date, setDate] = useState<string | null>(null);
  const [note, setNote] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const root = useRef<HTMLDivElement>(null);
  const said = cookDay(cook.made_on, today);

  const save = async (changes: Partial<Omit<Cook, 'id'>>) => {
    if (saving) return false;
    setSaving(true);
    const saved = await cooks.update(cook.id, changes);
    setSaving(false);
    return saved;
  };
  // The box goes, so what holds it keeps the focus.
  const keepFocus = () => root.current?.focus({ preventScroll: true });

  const rate = (event: MouseEvent, star: number) => {
    // The second click of a double click would clear what the first one set.
    if (event.detail > 1) return;
    void save({ rating: cook.rating === star ? null : star });
  };
  const saveDate = async (event: FormEvent) => {
    event.preventDefault();
    if (date && date !== cook.made_on) {
      if (await save({ made_on: date })) { setDate(null); onMoved(); }
      return;
    }
    setDate(null);
    keepFocus();
  };
  const saveNote = async (event: FormEvent) => {
    event.preventDefault();
    const next = note?.trim() || null;
    if (next !== cook.next_time && !(await save({ next_time: next }))) return;
    setNote(null);
    keepFocus();
  };

  return (
    <div ref={root} tabIndex={-1} className="space-y-2 py-2 outline-none">
      <div className="flex items-center gap-2">
        {date === null ? (
          <Button type="button" variant="ghost" className="-ml-4" aria-label={`Change date, ${said}`} onClick={() => setDate(cook.made_on)}>
            {cook.made_on === today ? 'Today' : said}
          </Button>
        ) : (
          <form onSubmit={saveDate} className="flex min-w-0 items-center gap-2">
            <Input type="date" aria-label="Date made" autoFocus required min="2000-01-01" max={today} value={date} onChange={(event) => setDate(event.target.value)} />
            <Button type="submit" variant="outline" size="icon" aria-label="Save date" disabled={saving}>
              <Check />
            </Button>
          </form>
        )}
        <Button type="button" variant="ghost" size="icon" className="ml-auto text-muted-foreground" aria-label={`Delete cook, ${said}`} onClick={onDelete}>
          <Trash2 />
        </Button>
      </div>
      <div role="group" aria-label="Rating" aria-busy={saving} className="-ml-3 flex">
        {STARS.map((star) => (
          <Button
            key={star}
            type="button"
            variant="ghost"
            size="icon"
            aria-pressed={cook.rating === star}
            aria-label={`${star} of 5`}
            className="[&_svg]:size-5 motion-reduce:transition-none motion-reduce:active:scale-100"
            onClick={(event) => rate(event, star)}
          >
            <Star aria-hidden="true" className={star <= (cook.rating ?? 0) ? 'fill-current text-primary' : 'text-muted-foreground'} />
          </Button>
        ))}
      </div>
      {note !== null ? (
        <form onSubmit={saveNote} className="space-y-2">
          <Textarea aria-label="Next time" autoFocus rows={2} maxLength={NEXT_TIME_MAX} value={note} onChange={(event) => setNote(event.target.value)} />
          <Button type="submit" disabled={saving}>Save</Button>
        </form>
      ) : (
        <>
          {cook.next_time && <p className="whitespace-pre-wrap break-words">Next time: {cook.next_time}</p>}
          <Button type="button" variant="ghost" className="-ml-4 text-muted-foreground" aria-label={cook.next_time ? 'Edit next time' : undefined} onClick={() => setNote(cook.next_time ?? '')}>
            {cook.next_time ? 'Edit' : 'Add a next time'}
          </Button>
        </>
      )}
    </div>
  );
}

/** "Made it", and what came of the times before. The owner's alone. */
export function MadeIt({ cooks }: { cooks: Cooks }) {
  const [saving, setSaving] = useState(false);
  const [showPast, setShowPast] = useState(false);
  // Two taps can land before the button is drawn disabled, or just after a quick save.
  const busy = useRef(false);
  const nextId = useRef(crypto.randomUUID());
  const opener = useRef<HTMLButtonElement>(null);
  const { askDelete, deleteDialog } = useDeleteConfirm();
  const { list } = cooks;
  if (!list) return null;

  const today = toISODate(new Date());
  // Today's newest cook stays open for stars and a note, however often the recipe is reopened.
  const current = list[0]?.made_on === today ? list[0] : undefined;
  const past = current ? list.slice(1) : list;
  const summary = madeSummary(list, today);
  const note = latestNote(list);

  const made = async (event: MouseEvent) => {
    if (busy.current || event.detail > 1) return;
    busy.current = true;
    setSaving(true);
    if (await cooks.add(nextId.current)) nextId.current = crypto.randomUUID();
    setSaving(false);
    window.setTimeout(() => { busy.current = false; }, 1000);
  };

  const toOpener = () => opener.current?.focus({ preventScroll: true });
  const remove = (cook: Cook) => askDelete({
    title: `Delete the cook of ${cookDay(cook.made_on, today)}?`,
    description: 'Its stars and note go with it.',
    // Its row goes, so focus moves to a button that stays.
    returnFocusTo: () => opener.current,
    onConfirm: async () => { await cooks.remove(cook.id); },
  });

  return (
    <div className="space-y-2 text-sm">
      <Button ref={opener} type="button" variant="outline" aria-disabled={saving} className="aria-disabled:opacity-50" onClick={(event) => void made(event)}>
        <Check />
        Made it
      </Button>
      {current && <CookEntry key={current.id} cook={current} today={today} cooks={cooks} onDelete={() => remove(current)} onMoved={toOpener} />}
      {summary && <p className="text-muted-foreground">{summary}</p>}
      {note && note !== current?.next_time && <p className="whitespace-pre-wrap break-words">Next time: {note}</p>}
      {past.length > 0 && (
        <>
          <Button type="button" variant="ghost" className="-ml-4 text-muted-foreground" aria-expanded={showPast} onClick={() => setShowPast(!showPast)}>
            {showPast ? 'Hide past cooks' : 'Past cooks'}
          </Button>
          {showPast && (
            <ul className="divide-y">
              {past.map((cook) => (
                <li key={cook.id}>
                  <CookEntry cook={cook} today={today} cooks={cooks} onDelete={() => remove(cook)} onMoved={toOpener} />
                </li>
              ))}
            </ul>
          )}
        </>
      )}
      {deleteDialog}
    </div>
  );
}
