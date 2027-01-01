import { useRef, useState } from 'react';
import { PageImage } from './page-parts';
import { removeUnusedFiles } from '@/collections/stored-files';
import { ArrowDown, ArrowUp, Plus, Trash2 } from '@/components/ui/icons';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { useDeleteConfirm } from '@/hooks/useDeleteConfirm';
import { useSupabaseTable } from '@/hooks/useSupabaseTable';
import { uploadPhoto } from '@/lib/storage';
import { inOrder, moves, nextPosition } from './picture-order';

interface Picture {
  id: string;
  project_id: string;
  image_url: string;
  caption: string | null;
  position: number;
  created_at: string;
}

/** The pictures on a project's page. The owner adds, captions, orders and removes them here. */
export function ProjectPictures({ projectId, title, canEdit }: { projectId: string; title: string; canEdit: boolean }) {
  const { data, error, refresh, addItem, updateItem, removeItem } = useSupabaseTable<Picture>('project_pictures', {
    columns: 'id, project_id, image_url, caption, position, created_at',
    filter: { column: 'project_id', value: projectId },
    orderBy: { column: 'position', ascending: true },
  });
  const pictures = inOrder(data);
  const input = useRef<HTMLInputElement>(null);
  const add = useRef<HTMLButtonElement>(null);
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState('');
  const { askDelete, deleteDialog } = useDeleteConfirm();

  const upload = async (files: File[]) => {
    setBusy(true);
    setFailure('');
    let position = nextPosition(data);
    const refused: string[] = [];
    for (const file of files) {
      let url: string | undefined;
      try {
        url = await uploadPhoto(file);
        await addItem({ project_id: projectId, image_url: url, position: position++ });
      } catch (reason) {
        console.error('Could not add a picture:', reason);
        void removeUnusedFiles([url]);
        // Storage's own messages name the library, so only ours about the file are shown.
        refused.push(!url && reason instanceof Error && /^(Choose|That file|This browser)/.test(reason.message) ? `${file.name}: ${reason.message}` : file.name);
      }
    }
    if (refused.length) setFailure(`Could not add ${refused.join(', ')}`);
    setBusy(false);
  };

  const save = async (work: () => Promise<unknown>) => {
    setBusy(true);
    setFailure('');
    try {
      await work();
    } catch {
      setFailure('Could not save that change.');
    } finally {
      setBusy(false);
    }
  };

  const move = async (id: string, by: -1 | 1) => {
    if (busy) return;
    await save(async () => {
      for (const { id: moved, position } of moves(data, id, by)) await updateItem({ id: moved, updates: { position } });
    });
    // A moved card loses the focus. Back to the same button, or the other at an end.
    window.setTimeout(() => {
      const button = (which: number) => document.getElementById(`picture-${id}-${which}`);
      const asked = button(by);
      (asked?.ariaDisabled === 'true' ? button(-by) : asked)?.focus({ preventScroll: true });
    });
  };

  const remove = (picture: Picture) => askDelete({
    title: 'Remove this picture?',
    description: "This can't be undone.",
    confirmLabel: 'Remove',
    returnFocusTo: () => add.current,
    onConfirm: () => save(async () => {
      await removeItem(picture.id);
      void removeUnusedFiles([picture.image_url]);
    }),
  });

  if (!canEdit && !pictures.length && !error) return null;

  return (
    <section aria-label="Pictures" className="space-y-4">
      {error && (
        <div role="alert" className="flex flex-wrap items-center gap-x-3 gap-y-2 text-sm">
          Could not load the pictures.
          <Button variant="outline" className="min-h-11" onClick={() => void refresh()}>Retry</Button>
        </div>
      )}
      {pictures.length > 0 && (
        <ul role="list" className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:gap-6">
          {pictures.map((picture, index) => (
            <li key={picture.id} className="min-w-0 only:col-span-full">
              <figure className="space-y-2">
                <PageImage src={picture.image_url} alt={picture.caption || `${title}, picture ${index + 1}`} canEdit={canEdit} lazy />
                {!canEdit && picture.caption && (
                  <figcaption className="text-sm text-muted-foreground [overflow-wrap:anywhere]">{picture.caption}</figcaption>
                )}
              </figure>
              {canEdit && (
                <div className="flex flex-wrap items-center justify-end gap-2 pt-2">
                  <Input
                    key={picture.caption ?? ''}
                    aria-label={`Caption for picture ${index + 1}`}
                    placeholder="Caption"
                    defaultValue={picture.caption ?? ''}
                    autoComplete="off"
                    className="min-h-11 min-w-0 basis-full"
                    onKeyDown={(event) => { if (event.key === 'Enter') event.currentTarget.blur(); }}
                    onBlur={(event) => {
                      const caption = event.target.value.trim() || null;
                      // Not `save`: disabling the buttons here would swallow the press that ended the typing.
                      if (caption === picture.caption) return;
                      setFailure('');
                      updateItem({ id: picture.id, updates: { caption } }).catch(() => setFailure('Could not save the caption.'));
                    }}
                  />
                  {([[-1, 'earlier', ArrowUp, index === 0], [1, 'later', ArrowDown, index === pictures.length - 1]] as const).map(([by, word, Icon, end]) => (
                    <Button
                      key={by}
                      id={`picture-${picture.id}-${by}`}
                      variant="ghost"
                      size="icon"
                      aria-label={`Move picture ${index + 1} ${word}`}
                      // Not `disabled`, which would drop the focus.
                      aria-disabled={end || busy}
                      className="aria-disabled:opacity-50"
                      onClick={() => { if (!end) void move(picture.id, by); }}
                    >
                      <Icon className="h-4 w-4" />
                    </Button>
                  ))}
                  <Button
                    variant="ghost"
                    size="icon"
                    aria-label={`Remove picture ${index + 1}`}
                    className="text-muted-foreground hover:bg-destructive/10 hover:text-destructive"
                    onClick={() => remove(picture)}
                  >
                    <Trash2 className="h-4 w-4" />
                  </Button>
                </div>
              )}
            </li>
          ))}
        </ul>
      )}
      {failure && <p role="alert" className="text-sm text-destructive [overflow-wrap:anywhere]">{failure}</p>}
      {canEdit && (
        <>
          <Button ref={add} variant="outline" className="min-h-11" disabled={busy} onClick={() => input.current?.click()}>
            <Plus className="h-4 w-4" />
            {busy ? 'Saving…' : 'Add pictures'}
          </Button>
          <input
            ref={input}
            type="file"
            multiple
            accept="image/jpeg,image/png,image/webp,image/gif,image/heic"
            className="hidden"
            onChange={(event) => {
              const files = [...event.target.files ?? []];
              event.target.value = '';
              if (files.length) void upload(files);
            }}
          />
        </>
      )}
      {deleteDialog}
    </section>
  );
}
