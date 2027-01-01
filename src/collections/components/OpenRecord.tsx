import { useEffect, useRef, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { Pencil } from '@/components/ui/icons';
import { Navigate, useLocation, useNavigate } from 'react-router-dom';
import { CardDetailDialog } from '@/components/cards/CardDetailDialog';
import { Button } from '@/components/ui/button';
import { toast } from '@/hooks/use-toast';
import { safeHref } from '@/lib/safe-url';
import { closeRecord, pageAddress, recordIn } from '../record-address';
import { collectionQuery } from '../useCollection';
import { useConfirmRemove } from '../useConfirmRemove';
import type { CollectionConfig, CollectionRow } from '../types';
import { EntityFormDialog } from './EntityFormDialog';

interface OpenRecordProps<T extends CollectionRow> {
  config: CollectionConfig<T>;
  /** Every row, whatever the filters hide: a link may name any of them. */
  rows: T[];
  /** The rows on the page, in its order. */
  shown: T[];
  /** The rows are here, rather than on their way or refused. */
  ready: boolean;
  onUpdate?: (id: string, updates: Partial<T>) => unknown;
  onRemove?: (id: string) => void;
}

/** The record the address names, opened over the page. Drawn once by the page, so a link opens a record no card shows. */
export function OpenRecord<T extends CollectionRow>({ config, rows, shown: onPage, ready, onUpdate, onRemove }: OpenRecordProps<T>) {
  const navigate = useNavigate();
  const id = recordIn(useLocation().search);
  const record = id ? rows.find((row) => row.id === id) : undefined;
  const missing = !!id && !record && ready;
  const queryClient = useQueryClient();
  const shown = useRef<string | null>(null);
  const noun = config.noun.singular.toLowerCase();
  // Held here, not in the record below: it stays up while the record changes under it.
  const [viewing, setViewing] = useState(false);
  if (viewing && !record) setViewing(false);

  useEffect(() => {
    if (record) shown.current = record.id;
    if (!missing) return;
    // One that was open and has just been deleted needs no telling.
    if (shown.current === id) return closeRecord(navigate, id);
    let left = false;
    // The rows here may be a copy older than the record a link names, so the server is asked before it is called gone.
    queryClient.fetchQuery({ ...collectionQuery(config), staleTime: 0 }).then(
      (fresh) => {
        if (left || fresh.some((row) => row.id === id)) return;
        toast({ title: `That ${noun} is not here any more` });
        closeRecord(navigate, id);
      },
      // Offline or refused: not known, so nothing is said and the link is kept.
      () => {},
    );
    return () => { left = true; };
  }, [record, missing, id, noun, navigate, queryClient, config]);

  if (!record) return null;
  // A link made before the record had a page of its own, and Home's.
  if (config.page) return <Navigate to={pageAddress(config.path, String(record.slug))} replace />;
  const view = config.card.imageIsContent ? config.viewPicture : undefined;
  return (
    <>
      <Detail key={record.id} record={record} config={config} onUpdate={onUpdate} onRemove={onRemove} onImagePress={view && (() => setViewing(true))} />
      {viewing && view?.(record, onPage, Boolean(onUpdate), () => setViewing(false))}
    </>
  );
}

function Detail<T extends CollectionRow>({ record, config, onUpdate, onRemove, onImagePress }: Pick<OpenRecordProps<T>, 'config' | 'onUpdate' | 'onRemove'> & { record: T; onImagePress?: () => void }) {
  const navigate = useNavigate();
  const { card } = config;
  const title = card.title(record);
  const { confirmRemove, deleteDialog } = useConfirmRemove(title, onRemove && (() => onRemove(record.id)));

  return (
    <>
      <CardDetailDialog
        open
        onOpenChange={() => closeRecord(navigate, record.id)}
        onCloseAutoFocus={(event) => {
          event.preventDefault();
          // After the dialog has let go of the focus, and only if nothing else took it.
          window.setTimeout(() => {
            if (document.activeElement && document.activeElement !== document.body) return;
            const face = document.querySelector<HTMLElement>(`[data-record="${CSS.escape(record.id)}"] [role="button"]`);
            (face ?? document.getElementById('content'))?.focus({ preventScroll: true });
          }, 50);
        }}
        title={title}
        subtitle={config.detailSubtitle ? config.detailSubtitle(record) : card.subtitle?.(record)}
        imageUrl={card.image?.(record)}
        picture={config.detailPicture?.(record, Boolean(onUpdate))}
        cleanImage={Boolean(card.cleanImage)}
        link={safeHref(card.href?.(record))}
        badge={card.badge?.(record)}
        badgeContent={config.detailBadge?.(record)}
        imageIsContent={card.imageIsContent}
        onImagePress={onImagePress}
        imageIsLogo={card.imageFit === 'logo'}
        canEdit={Boolean(onUpdate)}
        downloadName={title}
        editAction={onUpdate && (
          // The same form as the pencil on the card, wearing a label: there is room for one here.
          <EntityFormDialog
            mode="edit"
            config={config}
            item={record}
            onSubmit={async (values) => { await onUpdate(record.id, values as Partial<T>); }}
            trigger={
              <Button variant="ghost" size="sm" className="text-muted-foreground hover:text-foreground">
                <Pencil className="h-4 w-4" />
                Edit
              </Button>
            }
          />
        )}
        onDelete={confirmRemove}
      >
        {config.renderDetail?.(record, onUpdate && ((updates) => onUpdate(record.id, updates)))}
      </CardDetailDialog>
      {deleteDialog}
    </>
  );
}
