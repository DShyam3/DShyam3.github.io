import { useEffect, useRef, useState, type MouseEvent } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { Link, useLocation, useNavigate, useParams } from 'react-router-dom';
import { resolveAppByPath } from '@/apps/manifests';
import { ALL_APP_MANIFESTS } from '@/apps/useActiveApp';
import { AppShell } from '@/components/layout/AppShell';
import { ArrowLeft, Pencil, Trash2 } from '@/components/ui/icons';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import { useAuth } from '@/contexts/AuthContext';
import { fromTop } from '@/hooks/useScrollPlace';
import { tabAddress } from '@/lib/last-address';
import { remember } from '@/lib/remember';
import NotFound from '@/pages/NotFound';
import { collectionQuery, useCollection } from '../useCollection';
import { useConfirmRemove } from '../useConfirmRemove';
import type { CollectionConfig, CollectionRow } from '../types';
import { EntityFormDialog } from './EntityFormDialog';

/** One record of a list on a page of its own, at /<path>/<slug>. The config's `page` says what is on it. */
export function RecordPage<T extends CollectionRow>({ config }: { config: CollectionConfig<T> }) {
  const slug = (useParams().slug ?? '').toLowerCase();
  return <RecordView key={slug} config={config} slug={slug} />;
}

function RecordView<T extends CollectionRow>({ config, slug }: { config: CollectionConfig<T>; slug: string }) {
  const { isAdmin, isAuthLoading } = useAuth();
  const navigate = useNavigate();
  const { pathname, state } = useLocation();
  const queryClient = useQueryClient();
  const { all, loading, error, refresh, updateItem, removeItem } = useCollection(config);
  const record = all.find((row) => row.slug === slug);
  const ready = !loading && !error && !isAuthLoading;
  const [gone, setGone] = useState(false);
  const [unread, setUnread] = useState(false);
  const seen = useRef(false);
  const left = useRef(false);
  const missing = !record && gone;

  // Once it has gone, so has how far down it was read: a draft's address is its title, and signing out takes both.
  useEffect(() => () => {
    if (left.current) fromTop(pathname, '');
  }, [pathname]);

  useEffect(() => {
    if (record) {
      seen.current = true;
      return;
    }
    if (!ready) return;
    // It was here and has just been deleted, or stopped being this visitor's to read.
    if (seen.current) {
      left.current = true;
      void navigate(config.path, { replace: true });
      return;
    }
    let stale = false;
    setUnread(false);
    // The rows here may be a copy older than the record, so the server is asked before it is called gone.
    queryClient.fetchQuery({ ...collectionQuery(config), staleTime: 0 }).then(
      (fresh) => { if (!stale && !fresh.some((row) => row.slug === slug)) setGone(true); },
      () => { if (!stale) setUnread(true); },
    );
    return () => { stale = true; };
  }, [record, ready, slug, navigate, queryClient, config]);

  const title = record ? config.card.title(record) : missing ? 'Page Not Found' : undefined;
  useEffect(() => {
    if (!title) return;
    document.title = title;
    // A draft's name must not outlast the draft on screen, as when signing out takes it away.
    return () => { document.title = config.title; };
  }, [title, config.title]);
  // An address that leads nowhere is not one for the app's menu to come back to. Runs after the shell has kept it.
  useEffect(() => {
    const app = resolveAppByPath(config.path, ALL_APP_MANIFESTS);
    if (missing && app) remember(`app:${app.id}`, null);
  }, [missing, config.path]);

  const canEdit = isAdmin;
  const onUpdate = record && canEdit ? (updates: Partial<T>) => updateItem(record.id, updates) : undefined;
  const { confirmRemove, deleteDialog } = useConfirmRemove(
    record ? config.card.title(record) : '',
    record && isAdmin ? () => removeItem(record.id) : undefined,
  );

  if (missing) return <NotFound />;

  // As the list was left: a step back where the card brought them here, its address otherwise.
  const back = (event: MouseEvent) => {
    if (!(state as { fromList?: boolean } | null)?.fromList) return;
    if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey) return;
    event.preventDefault();
    navigate(-1);
  };
  const failed = !record && (error || unread);

  return (
    <AppShell title={config.title} subtitle={config.subtitle}>
      <article className="mx-auto w-full min-w-0 max-w-3xl space-y-4 py-4">
        <Link
          to={tabAddress(config.path, pathname)}
          onClick={back}
          className="inline-flex min-h-11 items-center gap-2 rounded text-sm text-muted-foreground transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring [@media(hover:hover)_and_(pointer:fine)]:hover:text-foreground"
        >
          <ArrowLeft className="h-4 w-4" aria-hidden="true" />
          All {config.noun.plural.toLowerCase()}
        </Link>
        {record ? config.page?.body(record, onUpdate) : failed ? (
          <div role="alert" className="flex flex-wrap items-center gap-x-3 gap-y-2">
            Could not load this {config.noun.singular.toLowerCase()}.
            <Button variant="outline" className="min-h-11" onClick={() => { setUnread(false); void refresh(); }}>Retry</Button>
          </div>
        ) : (
          <div role="status" aria-label="Loading" className="space-y-4">
            <Skeleton className="h-10 w-3/4" />
            <Skeleton className="h-64 w-full rounded-xl" />
          </div>
        )}
        {record && onUpdate && (
          <div className="flex flex-wrap justify-end gap-2 border-t border-border/50 pt-4">
            {config.page?.ownerActions?.(record, onUpdate)}
            <EntityFormDialog
              mode="edit"
              config={config}
              item={record}
              onSubmit={async (values) => { await onUpdate(values as Partial<T>); }}
              trigger={
                <Button variant="ghost" size="sm" className="min-h-11 text-muted-foreground hover:text-foreground">
                  <Pencil className="h-4 w-4" />
                  Edit
                </Button>
              }
            />
            <Button variant="ghost" size="sm" onClick={confirmRemove} className="min-h-11 text-muted-foreground hover:bg-destructive/10 hover:text-destructive">
              <Trash2 className="h-4 w-4" />
              Delete
            </Button>
          </div>
        )}
      </article>
      {deleteDialog}
    </AppShell>
  );
}
