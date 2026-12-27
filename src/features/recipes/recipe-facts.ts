import type { FormValues } from '@/collections/types';

/** The numbers a recipe holds, with the ranges their columns allow. */
export const RECIPE_NUMBERS = { servings: 100, prep_minutes: 10_080, cook_minutes: 10_080 };

export const isRecipeNumber = (name: keyof typeof RECIPE_NUMBERS, value: number) =>
  Number.isInteger(value) && value >= 1 && value <= RECIPE_NUMBERS[name];

/** What is wrong with a recipe's numbers as typed, by field, or null. */
export function recipeFormErrors(values: FormValues): Record<string, string> | null {
  const errors: Record<string, string> = {};
  for (const name of Object.keys(RECIPE_NUMBERS) as (keyof typeof RECIPE_NUMBERS)[]) {
    const typed = values[name]?.trim();
    if (typed && !(/^\d+$/.test(typed) && isRecipeNumber(name, Number(typed)))) {
      errors[name] = `Enter a whole number from 1 to ${RECIPE_NUMBERS[name]}`;
    }
  }
  return Object.keys(errors).length ? errors : null;
}

/** 45 is "45 min", 60 is "1 hr", 90 is "1 hr 30 min". */
function duration(minutes: number): string {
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
