import { describe, expect, it } from 'vitest';
import { cleanCookedOn, cleanTags, recipeFacets, recipeFacts, recipeFormErrors } from './recipe-facts';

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

describe('recipe lists', () => {
  it('saves a comma list as an array, and nothing as nothing', () => {
    expect(cleanTags(' quick, Quick, say "hi" ,')).toBe('{"Quick","say \\"hi\\""}');
    expect(cleanCookedOn('Oven,hob')).toBe('{"oven","hob"}');
    expect(cleanTags(' , ')).toBe('');
  });

  it('refuses what the columns would', () => {
    expect(recipeFormErrors({ cooked_on: 'Oven, air fryer', place_country: 'IT', place_name: 'Sampleton' })).toBeNull();
    expect(Object.keys(recipeFormErrors({
      cooked_on: 'campfire',
      tags: Array.from({ length: 13 }, (_, i) => `t${i}`).join(),
      place_country: 'none',
      place_name: 'Sampleton',
    }) ?? {})).toEqual(['cooked_on', 'tags', 'place_country']);
  });

  it('offers a filter only for what some recipe uses', () => {
    expect(recipeFacets([{ id: '1', cooked_on: null, tags: ['quick'], place_country: null }]).map((facet) => facet.key)).toEqual(['tag']);
  });
});
