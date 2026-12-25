import type { QueryFunctionContext } from '@tanstack/react-query';
import { supabase } from '@/integrations/supabase/client';
import type { Json } from '@/integrations/supabase/types';
import { discoveryKey } from './discovery-key';
import { isDismissSource, parseKey, SKIP_MS, titleFacts, type DismissalAnswer } from './discovery-answers';

type Entry = [string, DismissalAnswer];
type Block = { token: string; entries: Entry[] };

function check(valid: unknown): asserts valid {
  if (!valid) throw new Error('Invalid Discover feedback');
}

function answer(reason: DismissalAnswer['reason'], source: Json, answeredAt: Json): DismissalAnswer {
  check(typeof source === 'string' && isDismissSource(source));
  check(typeof answeredAt === 'string' && Number.isFinite(Date.parse(answeredAt)));
  return { reason, source, answeredAt };
}

function unpack(payload: Json): Entry[] {
  check(payload && typeof payload === 'object' && !Array.isArray(payload));
  check(Array.isArray(payload.dismissed) && Array.isArray(payload.skips));
  const entries: Entry[] = [];
  for (const row of payload.dismissed) {
    check(Array.isArray(row) && row.length === 6);
    const [key, source, at, genres, language, year] = row;
    check(typeof key === 'string' && parseKey(key));
    check(genres === null || (Array.isArray(genres) && genres.every(Number.isInteger)));
    check(language === null || typeof language === 'string');
    check(year === null || typeof year === 'number');
    const facts = titleFacts({
      genre_ids: genres as number[] | null,
      original_language: language as string | null,
      year: year as number | null,
    });
    entries.push([key, { ...answer('not_interested', source, at), ...(facts ? { facts } : {}) }]);
  }
  for (const batch of payload.skips) {
    check(Array.isArray(batch) && batch.length === 4);
    const [media, source, at, ids] = batch;
    check((media === 'movie' || media === 'tv') && Array.isArray(ids));
    const skip = answer('skip', source, at);
    for (const id of ids) {
      check(typeof id === 'number' && Number.isInteger(id) && id > 0);
      entries.push([discoveryKey(media, id), skip]);
    }
  }
  return entries;
}

export async function readFeedback({ client, queryKey }: QueryFunctionContext): Promise<Block[]> {
  const previous = client.getQueryData<Block[]>(queryKey) ?? [];
  const cached = new Map(previous.map(block => [block.token, block]));
  const { data, error } = await supabase.rpc('discovery_feedback', {
    p_cutoff: new Date(Date.now() - SKIP_MS).toISOString(),
    // Bound the GET URL even after years of feedback. Unlisted blocks come back in full.
    p_known: [...cached.keys()].slice(-128),
  }, { get: true });
  if (error) throw new Error(error.message);
  check(Array.isArray(data));
  // Only returned blocks survive, so a Revert, reset or expiry can remove a whole block.
  return data.map(pair => {
    check(Array.isArray(pair) && pair.length === 2);
    const [token, payload] = pair;
    check(typeof token === 'string' && /^[a-f0-9]{32}$/.test(token));
    if (payload !== null) return { token, entries: unpack(payload) };
    const block = cached.get(token);
    check(block);
    return block;
  });
}
