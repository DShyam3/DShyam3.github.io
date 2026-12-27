import { supabase } from '@/integrations/supabase/client';
import type { FormValues } from '@/collections/types';

/** The article's title, author and picture from `links-metadata`'s answer, and nothing else in it. Null when the page could not be read. */
export function articleValues(data: unknown): Partial<FormValues> | null {
  if (!data || typeof data !== 'object' || (data as { ok?: unknown }).ok !== true) return null;
  const { name, article } = data as { name?: unknown; article?: { title?: unknown; author?: unknown; image?: unknown } | null };
  const values: Partial<FormValues> = {};
  const fill = (field: 'title' | 'author' | 'image_url', value: unknown) => {
    if (typeof value === 'string' && value.trim()) values[field] = value.trim();
  };
  fill('title', article?.title ?? name);
  fill('author', article?.author);
  fill('image_url', article?.image);
  return values;
}

/** Asks the server what the article at `url` says of itself; a browser cannot read another site's page. */
export async function fetchArticle(url: string): Promise<Partial<FormValues>> {
  const { data, error } = await supabase.functions.invoke('links-metadata', { body: { url } });
  if (error) throw error;
  const values = articleValues(data);
  if (!values) throw new Error('The page could not be read');
  return values;
}
