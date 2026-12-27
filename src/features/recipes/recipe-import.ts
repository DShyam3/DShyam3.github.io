import { supabase } from '@/integrations/supabase/client';
import type { FormValues } from '@/collections/types';
import { isRecipeNumber } from './recipe-facts';

const text = (value: unknown) => (typeof value === 'string' ? value.trim() : '');
const lines = (value: unknown) =>
  Array.isArray(value) ? value.map(text).filter(Boolean) : [];

/**
 * The recipe form's values from `links-metadata`'s recipe answer, by
 * allowlist; null when the page could not be read. The text comes from
 * someone else's page: it lands in the form as plain values for the owner to
 * check, and React renders it as text. Anything filled marks the recipe as
 * from a source rather than the owner's own.
 */
export function recipeValues(data: unknown): Partial<FormValues> | null {
  if (!data || typeof data !== 'object' || (data as { ok?: unknown }).ok !== true) return null;
  const recipe = (data as { recipe?: unknown }).recipe;
  if (!recipe || typeof recipe !== 'object') return {};
  const { title, description, image, ingredients, instructions, servings, prepMinutes, cookMinutes } =
    recipe as Record<string, unknown>;

  const values: Partial<FormValues> = {};
  if (text(title)) values.title = text(title);
  if (text(description)) values.description = text(description);
  // The form keeps only https images.
  if (/^https:\/\//i.test(text(image))) values.image_url = text(image);
  if (lines(ingredients).length) values.ingredients = lines(ingredients).join('\n');
  if (lines(instructions).length) values.instructions = lines(instructions).join('\n');
  const numbers = { servings, prep_minutes: prepMinutes, cook_minutes: cookMinutes };
  for (const name of ['servings', 'prep_minutes', 'cook_minutes'] as const) {
    const value = numbers[name];
    if (typeof value === 'number' && isRecipeNumber(name, value)) values[name] = String(value);
  }
  if (Object.keys(values).length) values.is_personal = 'false';
  return values;
}

/**
 * Asks the server for the recipe the page at `url` declares; a browser cannot
 * read another site's page. Throws when the page could not be read.
 */
export async function fetchRecipe(url: string): Promise<Partial<FormValues>> {
  const { data, error } = await supabase.functions.invoke('links-metadata', { body: { url, kind: 'recipe' } });
  if (error) throw error;
  const values = recipeValues(data);
  if (!values) throw new Error('The page could not be read');
  return values;
}
