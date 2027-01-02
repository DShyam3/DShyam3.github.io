import { useEffect, useRef, useState, type MouseEvent } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { EntityFormDialog } from '@/collections/components/EntityFormDialog';
import { NameLink } from '@/collections/components/NameLink';
import { collectionQuery, useCollection } from '@/collections/useCollection';
import { useConfirmRemove } from '@/collections/useConfirmRemove';
import { AppShell } from '@/components/layout/AppShell';
import { Button } from '@/components/ui/button';
import { ArrowLeft, Pencil, Trash2 } from '@/components/ui/icons';
import { Skeleton } from '@/components/ui/skeleton';
import { resolveRouteMeta } from '@/config/route-meta';
import { useAuth } from '@/contexts/AuthContext';
import { applyRouteMeta } from '@/hooks/useRouteMeta';
import { tabAddress } from '@/lib/last-address';
import { remember } from '@/lib/remember';
import { ProjectArticle } from './ProjectArticle';
import { labelFor, projectAddress, projectsCollection, skillList, type ProjectRow } from './projects';

const ACTION = 'min-h-11 text-muted-foreground';

/** One project at its own address. */
export function ProjectPage({ slug }: { slug: string }) {
  const { isAdmin } = useAuth();
  const navigate = useNavigate();
  const { pathname, state } = useLocation();
  const queryClient = useQueryClient();
  const { all, loading, error, refresh, updateItem, removeItem } = useCollection(projectsCollection);
  const project = all.find((row) => row.slug === slug);
  const ready = !loading && !error;
  const [gone, setGone] = useState(false);
  const [unread, setUnread] = useState(false);
  const seen = useRef(false);

  useEffect(() => {
    if (project) {
      seen.current = true;
      return;
    }
    if (!ready) return;
    // It was here and has just been deleted.
    if (seen.current) {
      void navigate('/projects', { replace: true });
      return;
    }
    let stale = false;
    setUnread(false);
    // The rows here may be a copy older than the project, so the server is asked before it is called gone.
    queryClient.fetchQuery({ ...collectionQuery(projectsCollection), staleTime: 0 }).then(
      (fresh) => { if (!stale && !fresh.some((row) => row.slug === slug)) setGone(true); },
      () => { if (!stale) setUnread(true); },
    );
    return () => { stale = true; };
  }, [project, ready, slug, navigate, queryClient]);

  const missing = !project && gone;
  useEffect(() => {
    const path = projectAddress({ slug });
    const app = resolveRouteMeta(path);
    if (project) applyRouteMeta({ path, title: `${project.title} · Projects`, description: project.summary ?? app.description });
    else if (missing) {
      applyRouteMeta({ ...app, noindex: true });
      // Not an address for the app's menu to come back to.
      remember('app:projects', null);
    }
  }, [slug, project, missing]);

  const { confirmRemove, deleteDialog } = useConfirmRemove(project?.title ?? '', project && isAdmin ? () => removeItem(project.id) : undefined);

  // As the list was left: a step back where the card brought them here, its address otherwise.
  const back = (event: MouseEvent) => {
    if (!(state as { fromList?: boolean } | null)?.fromList) return;
    if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey) return;
    event.preventDefault();
    navigate(-1);
  };

  return (
    <AppShell title="Projects" subtitle={projectsCollection.subtitle}>
      <article className="mx-auto w-full min-w-0 max-w-3xl space-y-4 py-4">
        <Link
          to={tabAddress('/projects', pathname)}
          onClick={back}
          className="inline-flex min-h-11 items-center gap-2 rounded text-sm text-muted-foreground transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring [@media(hover:hover)_and_(pointer:fine)]:hover:text-foreground"
        >
          <ArrowLeft className="h-4 w-4" aria-hidden="true" />
          All projects
        </Link>
        {project ? (
          <ProjectArticle
            project={project}
            canEdit={isAdmin}
            status={<NameLink config={projectsCollection} id={project.id} from="status" value={project.status}>{labelFor(project.status)}</NameLink>}
            skills={skillList(project.skills).map((skill) => <NameLink config={projectsCollection} id={project.id} from="skills" value={skill} />)}
          />
        ) : error || unread ? (
          <div role="alert" className="flex flex-wrap items-center gap-x-3 gap-y-2">
            Could not load this project.
            <Button variant="outline" className="min-h-11" onClick={() => { setUnread(false); void refresh(); }}>Retry</Button>
          </div>
        ) : missing ? (
          <p>There is no project at this address. It may have been moved or taken down.</p>
        ) : (
          <div role="status" aria-label="Loading" className="space-y-4">
            <Skeleton className="h-10 w-3/4" />
            <Skeleton className="h-64 w-full rounded-xl" />
          </div>
        )}
        {project && isAdmin && (
          <div className="flex flex-wrap justify-end gap-2 border-t border-border/50 pt-4">
            <EntityFormDialog
              mode="edit"
              config={projectsCollection}
              item={project}
              onSubmit={async (values) => { await updateItem(project.id, values as Partial<ProjectRow>); }}
              trigger={<Button variant="ghost" size="sm" className={`${ACTION} hover:text-foreground`}><Pencil className="h-4 w-4" />Edit</Button>}
            />
            <Button variant="ghost" size="sm" onClick={confirmRemove} className={`${ACTION} hover:bg-destructive/10 hover:text-destructive`}><Trash2 className="h-4 w-4" />Delete</Button>
          </div>
        )}
      </article>
      {deleteDialog}
    </AppShell>
  );
}
