import { describe, expect, it, vi } from 'vitest';

vi.mock('@/integrations/supabase/client', () => ({ supabase: {} }));

const { recipeValues } = await import('./recipe-import');

describe('recipeValues', () => {
  it('fills the recipe fields, lists one per line, and marks it as from a source', () => {
    expect(recipeValues({
      ok: true,
      recipe: {
        title: ' Tomato Soup ',
        description: 'Quick.',
        image: 'https://cook.example/soup.jpg',
        ingredients: ['2 tbsp oil', ' ', '1 onion'],
        instructions: ['1. Soften the onion.', '2. Simmer.'],
      },
    })).toEqual({
      title: 'Tomato Soup',
      description: 'Quick.',
      image_url: 'https://cook.example/soup.jpg',
      ingredients: '2 tbsp oil\n1 onion',
      instructions: '1. Soften the onion.\n2. Simmer.',
      is_personal: 'false',
    });
  });

  it('fills nothing, not even the source mark, when the page declared nothing', () => {
    expect(recipeValues({ ok: true, recipe: { title: null, description: null, image: null, ingredients: [], instructions: [] } })).toEqual({});
  });

  it('fills the numbers as strings, leaving out any that are not whole or in range', () => {
    expect(recipeValues({ ok: true, recipe: { servings: 4, prepMinutes: 15, cookMinutes: 90 } }))
      .toEqual({ servings: '4', prep_minutes: '15', cook_minutes: '90', is_personal: 'false' });
    expect(recipeValues({ ok: true, recipe: { servings: 101, prepMinutes: 1.5, cookMinutes: '20' } })).toEqual({});
    expect(recipeValues({ ok: true, recipe: { servings: null, prepMinutes: 0, cookMinutes: 10_081 } })).toEqual({});
  });

  it('keeps only an https image', () => {
    expect(recipeValues({ ok: true, recipe: { title: 'X', image: 'http://cook.example/x.jpg' } })).toEqual({ title: 'X', is_personal: 'false' });
    expect(recipeValues({ ok: true, recipe: { title: 'X', image: 'javascript:alert(1)' } })).toEqual({ title: 'X', is_personal: 'false' });
  });

  it('carries nothing beyond the recipe fields', () => {
    expect(recipeValues({ ok: true, recipe: { title: 'X', category: 'desserts', is_personal: 'true', link: 'https://evil.example' } }))
      .toEqual({ title: 'X', is_personal: 'false' });
  });

  it('is null when the page could not be read, or the answer is not one', () => {
    expect(recipeValues({ ok: false, reason: 'timeout' })).toBeNull();
    expect(recipeValues(null)).toBeNull();
    expect(recipeValues('ok')).toBeNull();
  });
});
