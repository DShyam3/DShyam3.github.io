import { describe, expect, it } from 'vitest';
import { recipeFacts, recipeFormErrors } from './recipe-facts';

describe('recipeFacts', () => {
  it('says what is known, in hours and minutes', () => {
    expect(recipeFacts({ servings: 4, prep_minutes: 45, cook_minutes: 90 })).toBe('Serves 4 · 45 min preparation · 1 hr 30 min cooking');
    expect(recipeFacts({ servings: null, prep_minutes: null, cook_minutes: 60 })).toBe('1 hr cooking');
  });

  it('is empty when nothing is known', () => {
    expect(recipeFacts({ servings: null, prep_minutes: null, cook_minutes: null })).toBe('');
  });
});

describe('recipeFormErrors', () => {
  it('allows empty fields and whole numbers in range', () => {
    expect(recipeFormErrors({ servings: '', prep_minutes: ' 1 ', cook_minutes: '10080' })).toBeNull();
    expect(recipeFormErrors({ servings: '100' })).toBeNull();
  });

  it('names each field that is not a whole number in range', () => {
    expect(recipeFormErrors({ servings: '101', prep_minutes: '1.5', cook_minutes: '0' })).toEqual({
      servings: 'Enter a whole number from 1 to 100',
      prep_minutes: 'Enter a whole number from 1 to 10080',
      cook_minutes: 'Enter a whole number from 1 to 10080',
    });
    expect(recipeFormErrors({ servings: 'four' })).toHaveProperty('servings');
  });
});
