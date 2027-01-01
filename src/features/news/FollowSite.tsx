import { useId, useRef, useState, type FormEvent } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { Rss } from '@/components/ui/icons';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { ResponsivePopover } from '@/components/ui/responsive-popover';
import { supabase } from '@/integrations/supabase/client';
import { FOLLOWED, findFeed, sourceId } from './follow';
import type { NewsSourceRow } from './useNewsData';

const FAILED = 'That did not save. Please try again.';

/** Follows a site by its RSS feed, and stops. Render it for the owner only. */
export function FollowSite({ sources }: { sources: readonly NewsSourceRow[] }) {
  const id = useId();
  const client = useQueryClient();
  const [address, setAddress] = useState('');
  const [busy, setBusy] = useState(false);
  const [said, setSaid] = useState<{ text: string; wrong?: boolean } | null>(null);
  const answer = useRef<HTMLParagraphElement>(null);
  const followed = sources.filter((source) => source.topic === FOLLOWED);

  const run = async (work: () => Promise<{ text: string; wrong?: boolean }>) => {
    if (busy) return;
    setBusy(true);
    setSaid(null);
    try {
      setSaid(await work());
    } catch (error) {
      console.error(error);
      setSaid({ text: FAILED, wrong: true });
    } finally {
      setBusy(false);
    }
  };

  const follow = (event: FormEvent) => {
    event.preventDefault();
    const typed = address.trim();
    if (!typed) return;
    void run(async () => {
      const feed = await findFeed(/^https?:\/\//i.test(typed) ? typed : `https://${typed}`);
      if (typeof feed === 'string') return { text: feed, wrong: true };
      const already = await supabase.from('news_sources').select('name').eq('feed_url', feed.url).limit(1);
      if (already.error) throw already.error;
      if (already.data.length) return { text: `You follow ${already.data[0].name} already.` };
      const { error } = await supabase.from('news_sources')
        .insert({ id: sourceId(feed.name), name: feed.name, topic: FOLLOWED, feed_url: feed.url, site_url: feed.site });
      if (error) throw error;
      await client.invalidateQueries({ queryKey: ['news_sources'] });
      setAddress('');
      return { text: `Following ${feed.name}. Its headlines arrive within the hour.` };
    });
  };

  const stop = (source: NewsSourceRow) => run(async () => {
    const { error } = await supabase.from('news_sources').delete().eq('id', source.id).eq('topic', FOLLOWED).select('id').single();
    if (error) throw error;
    // Its own button goes with it, so the keyboard waits on the answer.
    answer.current?.focus();
    await Promise.all(['news_sources', 'news_items'].map((table) => client.invalidateQueries({ queryKey: [table] })));
    return { text: `Stopped following ${source.name}.` };
  });

  return (
    <ResponsivePopover
      title="Follow a site"
      trigger={
        <Button variant="outline">
          <Rss aria-hidden="true" />
          Follow a site
        </Button>
      }
    >
      <form onSubmit={follow} noValidate className="space-y-2">
        <Label htmlFor={id}>Site address</Label>
        <div className="flex gap-2">
          <Input id={id} type="url" inputMode="url" autoComplete="off" autoCapitalize="none" value={address}
            onChange={(event) => { setAddress(event.target.value); setSaid(null); }}
            aria-invalid={said?.wrong} aria-describedby={`${id}-note ${id}-said`} className="min-w-0 flex-1" />
          <Button type="submit" aria-disabled={busy} className="shrink-0">{busy ? 'Looking…' : 'Follow'}</Button>
        </div>
        <p ref={answer} tabIndex={-1} id={`${id}-said`} role="status" className={said?.wrong ? 'text-sm text-destructive outline-none' : 'text-sm outline-none'}>{said?.text}</p>
        <p id={`${id}-note`} className="text-xs text-muted-foreground">Visitors see what you follow. Do not paste a private feed.</p>
      </form>
      {followed.length > 0 && (
        <ul aria-label="Sites you follow" className="divide-y divide-border">
          {followed.map((source) => (
            <li key={source.id} className="flex items-center justify-between gap-2">
              <span className="min-w-0 break-words text-sm">{source.name}</span>
              <Button type="button" variant="ghost" className="shrink-0" aria-disabled={busy} aria-label={`Stop following ${source.name}`} onClick={() => void stop(source)}>Stop</Button>
            </li>
          ))}
        </ul>
      )}
    </ResponsivePopover>
  );
}
