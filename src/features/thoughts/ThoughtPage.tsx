import { useEffect, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { Link, useNavigate } from 'react-router-dom';
import { EntityFormDialog } from '@/collections/components/EntityFormDialog';
import { collectionQuery, useCollection } from '@/collections/useCollection';
import { useConfirmRemove } from '@/collections/useConfirmRemove';
import { AppShell } from '@/components/layout/AppShell';
import { Button } from '@/components/ui/button';
import { ArrowLeft, Pencil, Trash2 } from '@/components/ui/icons';
import { Skeleton } from '@/components/ui/skeleton';
import { resolveRouteMeta } from '@/config/route-meta';
import { useAuth } from '@/contexts/AuthContext';
import { applyRouteMeta } from '@/hooks/useRouteMeta';
import { formatDateLong } from '@/lib/format-date';
import { remember } from '@/lib/remember';
import { safeImageSrc } from '@/lib/safe-url';
import { FormattedText } from './formatted-text';
import { londonToday, thoughtAddress } from './piece';
import { stateLabel, thoughtsCollection, type ThoughtRow } from './thoughts';

/** One piece at its own address. */
export function ThoughtPage({ slug }: { slug: string }) {
  const { isAdmin, isAuthLoading } = useAuth();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const { all, loading, error, refresh, updateItem, removeItem } = useCollection(thoughtsCollection);
  const thought = all.find((row) => row.slug === slug);

  // A list read before signing in holds no drafts, so the owner's is read again before a piece is called missing.
  const missing = !thought && !loading && !error;
  const [reread, setReread] = useState(false);
  useEffect(() => {
    if (!missing || isAuthLoading || reread) return;
    // Offline or refused: not known, so nothing is said.
    queryClient.fetchQuery({ ...collectionQuery(thoughtsCollection), staleTime: 0 }).then(() => setReread(true), () => {});
  }, [missing, isAuthLoading, reread, queryClient]);

  const label = thought && stateLabel(thought.published_on);
  const gone = missing && reread;
  useEffect(() => {
    const path = thoughtAddress({ slug });
    const app = resolveRouteMeta(path);
    if (thought) {
      applyRouteMeta({ path, title: `${thought.title} · Thoughts`, description: thought.excerpt ?? app.description, noindex: label !== undefined });
    } else if (gone) {
      applyRouteMeta({ ...app, noindex: true });
      // Not an address for the app's menu to come back to.
      remember('app:thoughts', null);
    }
    // A draft's words leave the tab with it, when the session ends under an open page too.
    return () => applyRouteMeta(app);
  }, [slug, thought, label, gone]);

  const save = async (updates: Partial<ThoughtRow>) => {
    if (!thought) return;
    const saved = await updateItem(thought.id, updates);
    if (saved.slug !== slug) navigate(thoughtAddress(saved), { replace: true });
  };

  return (
    <AppShell title="Thoughts" subtitle={thoughtsCollection.subtitle}>
      <div className="mx-auto w-full max-w-prose space-y-4 py-3">
        <Link
          to="/thoughts"
          className="inline-flex min-h-11 items-center gap-2 rounded text-xs text-muted-foreground transition-colors hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring"
        >
          <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
          All thoughts
        </Link>
        {thought ? (
          <Piece thought={thought} label={label} isAdmin={isAdmin} onSave={save} onRemove={async () => {
            await removeItem(thought.id);
            navigate('/thoughts', { replace: true });
          }} />
        ) : error ? (
          <div role="alert" className="space-y-4">
            <p>Could not load this piece.</p>
            <Button variant="outline" onClick={() => void refresh()}>Retry</Button>
          </div>
        ) : gone ? (
          <p>There is no piece at this address. It may have been moved or taken down.</p>
        ) : (
          <Skeleton className="h-96 rounded-lg" />
        )}
      </div>
    </AppShell>
  );
}

interface PieceProps {
  thought: ThoughtRow;
  /** Set while visitors cannot read it. */
  label: string | undefined;
  isAdmin: boolean;
  onSave: (updates: Partial<ThoughtRow>) => Promise<void>;
  onRemove: () => Promise<void>;
}

function Piece({ thought, label, isAdmin, onSave, onRemove }: PieceProps) {
  const [publishing, setPublishing] = useState(false);
  const { confirmRemove, deleteDialog } = useConfirmRemove(thought.title, onRemove);
  const image = safeImageSrc(thought.image_url);
  const kind = thoughtsCollection.facets[0].options.find((option) => option.key === thought.category);

  return (
    <article className="space-y-4 lg:space-y-6">
      <header className="space-y-2">
        <p className="text-xs text-muted-foreground">
          {/* "Essays" is the filter's word for many; one piece is an Essay. */}
          {[kind?.label.replace(/s$/, ''), label ?? formatDateLong(thought.published_on)].filter(Boolean).join(' · ')}
        </p>
        <h2 className="break-words font-sans text-2xl font-bold">{thought.title}</h2>
        {thought.excerpt && <p className="break-words text-base text-muted-foreground">{thought.excerpt}</p>}
      </header>
      {isAdmin && (
        <div className="flex flex-wrap items-center gap-2">
          {label && (
            <Button
              aria-disabled={publishing}
              className="aria-disabled:opacity-50"
              onClick={() => {
                if (publishing) return;
                setPublishing(true);
                // A failed save says so itself.
                onSave({ published_on: londonToday() }).catch(() => {}).finally(() => setPublishing(false));
              }}
            >
              Publish now
            </Button>
          )}
          <EntityFormDialog
            mode="edit"
            config={thoughtsCollection}
            item={thought}
            onSubmit={(values) => onSave(values as Partial<ThoughtRow>)}
            trigger={<Button variant="outline"><Pencil aria-hidden="true" />Edit</Button>}
          />
          <Button variant="ghost" onClick={confirmRemove}><Trash2 aria-hidden="true" />Delete</Button>
        </div>
      )}
      {image && <img src={image} alt="" className="aspect-video w-full rounded-lg object-cover" />}
      {thought.body && <FormattedText text={thought.body} />}
      {deleteDialog}
    </article>
  );
}
