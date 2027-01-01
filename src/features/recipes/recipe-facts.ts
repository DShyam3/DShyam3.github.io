import type { FacetDef, FormValues } from '@/collections/types';

/** The numbers a recipe holds, with the ranges their columns allow. */
export const RECIPE_NUMBERS = { servings: 100, prep_minutes: 10_080, cook_minutes: 10_080 };

export const isRecipeNumber = (name: keyof typeof RECIPE_NUMBERS, value: number) =>
  Number.isInteger(value) && value >= 1 && value <= RECIPE_NUMBERS[name];

/** The values the `cooked_on` column allows. */
const COOKED_ON = ['oven', 'hob', 'grill', 'air fryer', 'slow cooker', 'microwave', 'no cooking'];
const MAX_TAGS = 12;

const regionNames = new Intl.DisplayNames(['en-GB'], { type: 'region', fallback: 'none' });
export const countryName = (code: string) => regionNames.of(code) ?? code;

/** A comma list as typed, or a stored array as the form shows it; repeats dropped whatever their case. */
const listOf = (typed: string) =>
  [...new Map(typed.split(',').map((part) => part.trim()).filter(Boolean).map((part) => [part.toLowerCase(), part])).values()];

/** A list as the Postgres array literal its column takes from a string; '' saves as NULL. */
const arrayLiteral = (parts: string[]) =>
  parts.length ? `{${parts.map((part) => `"${part.replace(/[\\"]/g, '\\$&')}"`).join(',')}}` : '';

export const cleanTags = (typed: string) => arrayLiteral(listOf(typed));
export const cleanCookedOn = (typed: string) => arrayLiteral(listOf(typed.toLowerCase()));

/** What is wrong with a recipe as typed, by field, or null. */
export function recipeFormErrors(values: FormValues): Record<string, string> | null {
  const errors: Record<string, string> = {};
  for (const name of Object.keys(RECIPE_NUMBERS) as (keyof typeof RECIPE_NUMBERS)[]) {
    const typed = values[name]?.trim();
    if (typed && !(/^\d+$/.test(typed) && isRecipeNumber(name, Number(typed)))) {
      errors[name] = `Enter a whole number from 1 to ${RECIPE_NUMBERS[name]}`;
    }
  }
  if (listOf(values.cooked_on?.toLowerCase() ?? '').some((way) => !COOKED_ON.includes(way))) {
    errors.cooked_on = `Use: ${COOKED_ON.join(', ')}`;
  }
  if (listOf(values.tags ?? '').length > MAX_TAGS) errors.tags = `Use up to ${MAX_TAGS} tags`;
  if ((values.style?.trim().length ?? 0) > 40) errors.style = 'Use up to 40 characters';
  const place = values.place_name?.trim();
  if (place && place.length > 80) errors.place_name = 'Use up to 80 characters';
  else if (place && (!values.place_country || values.place_country === 'none')) errors.place_country = 'Pick the country of this place';
  return Object.keys(errors).length ? errors : null;
}

/** 45 is "45 min", 60 is "1 hr", 90 is "1 hr 30 min". */
export function duration(minutes: number): string {
  const hours = Math.floor(minutes / 60);
  return [hours && `${hours} hr`, minutes % 60 && `${minutes % 60} min`].filter(Boolean).join(' ');
}

/** "Serves 4 · 15 min preparation · 1 hr cooking", only what is known; '' when nothing is. */
export function recipeFacts(recipe: { servings: number | null; prep_minutes: number | null; cook_minutes: number | null }): string {
  return [
    recipe.servings && `Serves ${recipe.servings}`,
    recipe.prep_minutes && `${duration(recipe.prep_minutes)} preparation`,
    recipe.cook_minutes && `${duration(recipe.cook_minutes)} cooking`,
  ].filter(Boolean).join(' · ');
}

interface Sortable {
  cooked_on: string[] | null;
  tags: string[] | null;
  place_country: string | null;
}

/** Filters for what some recipe uses; one no recipe uses is left out. */
export function recipeFacets<T extends Sortable & { id: string; [column: string]: unknown }>(rows: T[]): FacetDef<T>[] {
  const used = <V,>(pick: (row: T) => V[]) => new Set(rows.flatMap(pick));
  const cooked = used((row) => row.cooked_on ?? []);
  const tags = used((row) => row.tags ?? []);
  const countries = used((row) => (row.place_country ? [row.place_country] : []));
  const facets: FacetDef<T>[] = [
    {
      key: 'cooked',
      field: 'cooked_on',
      label: 'Cooked on',
      options: COOKED_ON.filter((way) => cooked.has(way)).map((way) => ({ key: way, label: way.replace(/^./, (letter) => letter.toUpperCase()) })),
      match: (row, way) => Boolean(row.cooked_on?.includes(way)),
    },
    {
      key: 'tag',
      field: 'tags',
      label: 'Tag',
      options: [...tags].sort().map((tag) => ({ key: tag, label: tag })),
      match: (row, tag) => Boolean(row.tags?.includes(tag)),
    },
    {
      key: 'country',
      field: 'place_country',
      label: 'Country',
      options: [...countries].map((code) => ({ key: code, label: countryName(code) })).sort((a, b) => a.label.localeCompare(b.label)),
    },
  ];
  return facets.filter((facet) => facet.options.length);
}
