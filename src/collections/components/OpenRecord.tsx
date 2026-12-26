import { useEffect, useRef } from 'react';
import { useIsFetching } from '@tanstack/react-query';
import { Pencil } from 'lucide-react';
import { useLocation, useNavigate } from 'react-router-dom';
import { CardDetailDialog } from '@/components/cards/CardDetailDialog';
import { Button } from '@/components/ui/button';
import { toast } from '@/hooks/use-toast';
import { safeHref } from '@/lib/safe-url';
import { closeRecord, recordIn } from '../record-address';
import { collectionQuery } from '../useCollection';
import { useConfirmRemove } from '../useConfirmRemove';
import type { CollectionConfig, CollectionRow } from '../types';
import { EntityFormDialog } from './EntityFormDialog';

interface OpenRecordProps<T extends CollectionRow> {
  config: CollectionConfig<T>;
  /** Every row, whatever the filters hide: a link may name any of them. */
  rows: T[];
  /** The rows are here, rather than on their way or refused. */
  ready: boolean;
  onUpdate?: (id: string, updates: Partial<T>) => void;
  onRemove?: (id: string) => void;
}

/** The record the address names, opened over the page. Drawn once by the page, so a link opens a record no card shows. */
export function OpenRecord<T extends CollectionRow>({ config, rows, ready, onUpdate, onRemove }: OpenRecordProps<T>) {
  const navigate = useNavigate();
  const id = recordIn(useLocation().search);
  const record = id ? rows.find((row) => row.id === id) : undefined;
  // Rows kept from the last visit may be older than the record a link names.
  const reading = useIsFetching({ queryKey: collectionQuery(config).queryKey }) > 0;
  const missing = !!id && !record && ready && !reading;
  const shown = useRef<string | null>(null);
  const noun = config.noun.singular.toLowerCase();

  useEffect(() => {
    if (record) shown.current = record.id;
    if (!missing) return;
    // One that was open and has just been deleted needs no telling.
    if (shown.current !== id) toast({ title: `That ${noun} is not here any more` });
    closeRecord(navigate, id);
  }, [record, missing, id, noun, navigate]);

  return record ? <Detail key={record.id} record={record} config={config} onUpdate={onUpdate} onRemove={onRemove} /> : null;
}

function Detail<T extends CollectionRow>({ record, config, onUpdate, onRemove }: Omit<OpenRecordProps<T>, 'rows' | 'ready'> & { record: T }) {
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
          const face = document.querySelector<HTMLElement>(`[data-record="${CSS.escape(record.id)}"] [role="button"]`);
          (face ?? document.getElementById('main'))?.focus();
        }}
        title={title}
        subtitle={card.subtitle?.(record)}
        imageUrl={card.image?.(record)}
        cleanImage={Boolean(card.cleanImage)}
        link={safeHref(card.href?.(record))}
        badge={card.badge?.(record)}
        imageIsContent={card.imageIsContent}
        imageIsLogo={card.imageFit === 'logo'}
        canEdit={Boolean(onUpdate)}
        downloadName={title}
        editAction={onUpdate && (
          // The same form as the pencil on the card, wearing a label: there is room for one here.
          <EntityFormDialog
            mode="edit"
            config={config}
            item={record}
            onSubmit={(values) => onUpdate(record.id, values as Partial<T>)}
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
        {config.renderDetail?.(record)}
      </CardDetailDialog>
      {deleteDialog}
    </>
  );
}
