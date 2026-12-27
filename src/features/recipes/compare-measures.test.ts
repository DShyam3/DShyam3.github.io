import { describe, expect, it } from 'vitest';
import { otherMeasures } from './compare-measures';

describe('otherMeasures', () => {
  it.each([
    ['1 cup plain flour', '240 ml · 120 g'],
    ['1/2 cup butter, softened', '120 ml · 115 g'],
    ['200g plain flour', '1⅔ cups · 400 ml'],
    ['Butter 100g', '½ cup · 105 ml'],
    ['0.5 oz butter', '1 tbsp · 15 ml · 14 g'],
    ['1/4 tsp salt', '1.3 ml · 1.5 g'],
    ['2-3 tbsp soy sauce', '30-45 ml'],
    ['1 cup plus 2 tbsp flour', '270 ml · 135 g'],
    ['1 lb 4 oz beef', '565 g'],
    ['1 pint milk', '2⅜ cups · 570 ml · 570 g'],
    ['1 litre stock', '4⅛ cups · 1 kg'],
  ])('%s is also %s', (line, other) => {
    expect(otherMeasures(line)).toBe(other);
  });

  it('does not repeat what the line says', () => {
    expect(otherMeasures('1 cup (240 ml) milk')).toBe('240 g');
    expect(otherMeasures('100g/3½oz butter')).toBe('½ cup · 105 ml');
  });

  it('weighs only what it knows, not what is named after it', () => {
    for (const line of ['1 cup chopped onion', '1 cup rice vinegar', '1 cup butter beans', '1 cup milk chocolate chips', '1 cup salted peanuts', '2 cups cooked rice', '1 cup coconut flour']) {
      expect(otherMeasures(line)).not.toContain('g');
    }
  });

  it('says nothing where there is nothing to compare', () => {
    for (const line of ['2 eggs', '1.5kg potatoes', '20 cm tin', '500g-1kg flour', 'Salt to taste', '1,5 kg potatoes', '']) expect(otherMeasures(line)).toBeNull();
  });

  it('is quick on a long line', () => {
    const started = Date.now();
    for (const piece of ['1 ', '1 cup ', ' ', '(', ' butter', ' softened', 'plus 1 cup ', 'a ']) otherMeasures(`1 cup ${piece.repeat(20_000)}!`);
    expect(Date.now() - started).toBeLessThan(2000);
  });
});
