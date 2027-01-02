import { useRef, useState, type FormEvent } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { cleanNote, noteKey, notesQuery, NOTE_MAX, saveNote } from '../notes-query';
import { useOnline } from '../rewatch-query';

/** The owner's one line about a title. Only for the owner: whoever shows this has checked. */
export function TitleNote({ kind, titleId }: { kind: 'movie' | 'show'; titleId: string }) {
  const client = useQueryClient();
  const online = useOnline();
  const holder = useRef<HTMLDivElement>(null);
  const { data, isError, refetch } = useQuery(notesQuery);
  /** What is being written, or null while the box is closed. */
  const [typed, setTyped] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [failed, setFailed] = useState(false);
  const key = noteKey(kind, titleId);
  const note = data?.[key] ?? null;

  // The box and its buttons come and go, so what holds them keeps the focus.
  const close = () => {
    setTyped(null);
    setFailed(false);
    holder.current?.focus({ preventScroll: true });
  };

  const save = async (event: FormEvent) => {
    event.preventDefault();
    if (saving || typed === null) return;
    const next = cleanNote(typed);
    if (next === note) return close();
    setSaving(true);
    setFailed(false);
    try {
      await saveNote(kind, titleId, next);
      // A read already on its way could bring the old note back.
      await client.cancelQueries({ queryKey: notesQuery.queryKey });
      client.setQueryData(notesQuery.queryKey, (was) => {
        // Signed out meanwhile: one note must not pass for all of them.
        if (!was) return was;
        const { [key]: _gone, ...rest } = was;
        return next === null ? rest : { ...rest, [key]: next };
      });
      close();
    } catch {
      setFailed(true);
    } finally {
      setSaving(false);
    }
  };

  if (!data) {
    return isError ? (
      <p role="alert" className="flex flex-wrap items-center gap-x-2 text-xs text-muted-foreground">
        Could not load your note.
        <Button type="button" variant="ghost" size="sm" onClick={() => void refetch()}>Try again</Button>
      </p>
    ) : null;
  }

  return (
    <div ref={holder} tabIndex={-1} className="text-sm outline-none">
      {typed !== null ? (
        <form onSubmit={save} className="space-y-2">
          <div className="flex flex-wrap items-center gap-2">
            <Input
              aria-label="Your note"
              autoFocus
              // A note joined from two shows can be longer than a new one may be.
              maxLength={Math.max(NOTE_MAX, note?.length ?? 0)}
              value={typed}
              onChange={(event) => setTyped(event.target.value)}
              className="min-h-11 min-w-0 flex-[1_1_12rem]"
            />
            <Button type="submit" disabled={saving || !online}>Save</Button>
            <Button type="button" variant="ghost" disabled={saving} onClick={close}>Cancel</Button>
          </div>
          {failed && <p role="alert" className="text-xs text-destructive">Could not save. Try again.</p>}
        </form>
      ) : note ? (
        <p className="flex flex-wrap items-center gap-x-2">
          <span className="min-w-0 break-words text-foreground">{note}</span>
          <Button type="button" variant="ghost" size="sm" aria-label="Edit note" className="text-muted-foreground" disabled={!online} onClick={() => setTyped(note)}>Edit</Button>
        </p>
      ) : (
        <Button type="button" variant="ghost" size="sm" className="-ml-3 text-muted-foreground" disabled={!online} onClick={() => setTyped('')}>Add a note</Button>
      )}
    </div>
  );
}
