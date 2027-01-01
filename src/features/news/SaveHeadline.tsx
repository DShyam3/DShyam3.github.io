import { useRef, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Bookmark, BookmarkCheck, Loader2 } from '@/components/ui/icons';
import { Link } from 'react-router-dom';
import { Button } from '@/components/ui/button';
import { recordAddress } from '@/collections/record-address';
import { savedAs } from '@/collections/same-address';
import { collectionQuery } from '@/collections/useCollection';
import { fetchArticle } from '@/features/articles/article-metadata';
import { articlesCollection } from '@/features/articles/articles';
import { patchCollection } from '@/hooks/useSupabaseTable';
import { useToast } from '@/hooks/use-toast';
import { supabase } from '@/integrations/supabase/client';
import { flushPublicQueryPersistence } from '@/lib/query-cache-persistence';
import type { HeadlineRow } from './useNewsData';

const articles = collectionQuery(articlesCollection);

/** Keeps a headline in Articles, unread; once kept, it opens it there. Render it for the owner only. */
export function SaveHeadline({ headline, source }: { headline: HeadlineRow; source: string }) {
  const { data: rows, refetch } = useQuery(articles);
  const client = useQueryClient();
  const { toast } = useToast();
  const [saving, setSaving] = useState(false);
  const justSaved = useRef(false);
  const find = (list: typeof rows) => savedAs(headline.url, (list ?? []).map((row) => ({ id: row.id, url: row.link })));
  const saved = find(rows);

  if (saved) {
    return (
      <Button asChild variant="ghost" size="icon" className="h-11 w-11 shrink-0">
        <Link
          // The button that was pressed is gone, so the keyboard goes on from here.
          ref={(link) => {
            if (!link || !justSaved.current) return;
            justSaved.current = false;
            // Not when the reader has gone on to something else meanwhile.
            if (document.activeElement === document.body) link.focus({ preventScroll: true });
          }}
          to={recordAddress('/articles', saved.id)}
          aria-label={`Open ${headline.title} in Articles`}
        >
          <BookmarkCheck aria-hidden="true" className="text-primary" />
        </Link>
      </Button>
    );
  }

  const save = async () => {
    if (saving) return;
    setSaving(true);
    try {
      // Until the saved articles are here, nobody can say whether this is one of them.
      if (!rows) {
        justSaved.current = true;
        const { data, error } = await refetch();
        if (error) throw error;
        if (find(data)) return;
        justSaved.current = false;
      }
      // The page's own author and picture when it gives them; the headline is enough without.
      const page = await fetchArticle(headline.url).catch(() => null);
      const { data, error } = await supabase
        .from('articles')
        .insert({
          title: headline.title,
          link: headline.url,
          author: page?.author || source,
          image_url: page?.image_url?.startsWith('https://') ? page.image_url : null,
        })
        .select(articlesCollection.columns)
        .single()
        .overrideTypes<{ id: string; created_at: string }, { merge: false }>();
      if (error) throw error;
      justSaved.current = true;
      await patchCollection(client, articles.queryKey, data.id, data);
      toast({ title: 'Saved to Articles' });
      await flushPublicQueryPersistence(client);
    } catch (error) {
      justSaved.current = false;
      console.error(error);
      toast({ title: 'Could not save this to Articles. Please try again.', variant: 'destructive' });
    } finally {
      setSaving(false);
    }
  };

  return (
    <Button
      type="button"
      variant="ghost"
      size="icon"
      className="h-11 w-11 shrink-0"
      aria-label={`Save ${headline.title} to Articles`}
      aria-disabled={saving}
      onClick={() => void save()}
    >
      {saving ? <Loader2 aria-hidden="true" className="motion-safe:animate-spin" /> : <Bookmark aria-hidden="true" />}
    </Button>
  );
}
