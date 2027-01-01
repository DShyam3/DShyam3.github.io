import { describe, expect, it, vi } from 'vitest';
import { articlesCollection, type ArticleRow } from '@/features/articles/articles';
import { projectsCollection, type ProjectRow } from '@/features/projects/projects';
import { recipesCollection, type RecipeRow } from '@/features/recipes/recipes';

// The configs reach the database client, which needs an address no test has.
vi.mock('@/integrations/supabase/client', () => ({ supabase: {} }));

const recipe = (prep_minutes: number | null, cook_minutes: number | null) =>
  recipesCollection.card.subtitle!({ prep_minutes, cook_minutes } as RecipeRow);

describe('what a card says and in what order', () => {
  it('gives a recipe its total time, or nothing', () => {
    expect(recipe(30, 45)).toBe('1 hr 15 min');
    expect(recipe(null, 20)).toBe('20 min');
    expect(recipe(null, null)).toBeUndefined();
  });

  it('puts unread articles first and holds finished ones back', () => {
    const rows = ['finished', 'reading', 'unread'].map((status) => ({ status }) as ArticleRow);
    expect([...rows].sort(articlesCollection.sortOptions![0].compare).map((row) => row.status))
      .toEqual(['unread', 'reading', 'finished']);
    const reading = articlesCollection.facets.find((facet) => facet.key === 'status')!;
    expect(rows.filter((row) => reading.match!(row, reading.defaultValue!)).map((row) => row.status))
      .toEqual(['reading', 'unread']);
  });

  it('puts what is being built first, then finished, then planned', () => {
    const rows = ['planned', 'done', 'in-progress'].map((status) => ({ status }) as ProjectRow);
    expect(rows.sort(projectsCollection.sortOptions![0].compare).map((row) => row.status))
      .toEqual(['in-progress', 'done', 'planned']);
  });
});
