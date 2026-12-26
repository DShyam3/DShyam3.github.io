import { beforeEach, expect, it, vi } from 'vitest';
import { deleteVisitedCountry } from './useVisitedCountries';

const backend = vi.hoisted(() => ({ deleted: [] as string[], refuse: '' }));
vi.mock('@/integrations/supabase/client', () => ({
  supabase: {
    from: (table: string) => ({
      delete: () => ({
        eq: async (column: string, value: string) => {
          if (table === backend.refuse) return { error: new Error('refused') };
          backend.deleted.push(`${table} ${column}=${value}`);
          return { error: null };
        },
      }),
    }),
  },
}));
beforeEach(() => { backend.deleted = []; backend.refuse = ''; });

it('removes the cities of a country before the country itself', async () => {
  await deleteVisitedCountry('PT');
  expect(backend.deleted).toEqual(['visited_cities country_code=PT', 'visited_countries country_code=PT']);
});

it('keeps the country when its cities could not be removed, so none is left behind', async () => {
  backend.refuse = 'visited_cities';
  await expect(deleteVisitedCountry('PT')).rejects.toThrow('refused');
  expect(backend.deleted).toEqual([]);
});
