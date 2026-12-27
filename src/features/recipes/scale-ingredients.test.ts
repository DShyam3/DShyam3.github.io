import { describe, expect, it } from 'vitest';
import { canScale, scaleLine, shoppingList, staysAsWritten } from './scale-ingredients';

describe('scaleLine', () => {
  it.each([
    ['2 eggs', 2, '4 eggs'],
    ['1.5 cups milk', 2, '3 cups milk'],
    ['1/2 tsp salt', 3, '1½ tsp salt'],
    ['1⁄2 tsp salt', 2, '1 tsp salt'],
    ['1 1/2 cups flour', 0.5, '¾ cups flour'],
    ['1½ cups flour', 2, '3 cups flour'],
    ['⅓ cup oil', 2, '⅔ cup oil'],
    ['¼ cup oil', 0.5, '⅛ cup oil'],
    ['⅛ tsp saffron', 0.5, '1/16 tsp saffron'],
    ['• 3 onions, cut in 8', 2, '• 6 onions, cut in 8'],
    ['About 200g rice', 2, 'About 400g rice'],
    ['2-3 cloves garlic', 2, '4-6 cloves garlic'],
    ['2‑3 cloves garlic', 2, '4‑6 cloves garlic'],
    ['2 to 3 limes', 2, '4 to 6 limes'],
    ['2 x 400 g tins tomatoes', 2, '4 x 400 g tins tomatoes'],
    ['1 (400 g) tin beans', 2, '2 (400 g) tin beans'],
    ['1 tin (400 g) beans', 2, '2 tin (400 g) beans'],
    ['1 cup (240 ml) stock', 2, '2 cup (480 ml) stock'],
    ['200g/7oz butter', 2, '400g/14oz butter'],
    ['2 lbs (900 g each) joints', 2, '4 lbs (900 g each) joints'],
    ['1,000 ml water', 0.5, '500 ml water'],
    ['25 g yeast', 0.5, '13 g yeast'],
    ['5 g yeast', 0.5, '2.5 g yeast'],
    ['1.25 kg potatoes', 2, '2.5 kg potatoes'],
    ['0.04 kg spice', 0.5, '0.02 kg spice'],
    ['25 cherries', 0.5, '13 cherries'],
    ['1-1/2 cups flour', 2, '3 cups flour'],
    ['2-2 1/2 cups flour', 2, '4-5 cups flour'],
    ['1/2-3/4 cup oil', 2, '1-1½ cup oil'],
    ['Juice of 1 lemon', 2, 'Juice of 2 lemon'],
    ['Zest and juice of 2 limes', 0.5, 'Zest and juice of 1 limes'],
    ['1 cup plus 2 tbsp flour', 2, '2 cup plus 4 tbsp flour'],
    ['1 cup (240 ml) plus 2 tbsp milk', 2, '2 cup (480 ml) plus 4 tbsp milk'],
    ['2 eggs, plus 1 yolk', 2, '4 eggs, plus 2 yolk'],
    ['1 lb and 4 oz beef', 2, '2 lb and 8 oz beef'],
    ['1 cup flour plus extra for a 20 cm tin', 2, '2 cup flour plus extra for a 20 cm tin'],
  ])('%s times %s', (line, factor, result) => {
    expect(scaleLine(line, factor)).toBe(result);
  });

  // A line of several amounts must not contradict itself.
  it.each([
    ['1.5kg/3lb 5oz beef', '3kg/6lb 10oz beef'],
    ['1 cup (240ml/8 fl oz) milk', '2 cup (480ml/16 fl oz) milk'],
    ['1 1/4 cups (300 ml, 10 fl oz) milk', '2½ cups (600 ml, 20 fl oz) milk'],
    ['2 cups flour (240 g)', '4 cups flour (480 g)'],
    ['100g/3½oz butter, plus 25g/1oz', '200g/7oz butter, plus 50g/2oz'],
    ['500g-1kg beef', '1000g-2kg beef'],
    ['1 cup to 1 1/2 cups stock', '2 cup to 3 cups stock'],
    ['1 tbsp fresh thyme or 1 tsp dried', '2 tbsp fresh thyme or 2 tsp dried'],
    ['2 (or 3) eggs', '4 (or 6) eggs'],
    ['Zest of 1 lemon and juice of 2', 'Zest of 2 lemon and juice of 4'],
    ['2 onions (about 200 g)', '4 onions (about 400 g)'],
    ['2 onions, 1 chopped and 1 sliced', '4 onions, 2 chopped and 2 sliced'],
    ['salt and pepper, 1 tsp each', 'salt and pepper, 2 tsp each'],
    ['Flour: 200 g', 'Flour: 400 g'],
    ['Butter 100g', 'Butter 200g'],
    ['1) 2 eggs', '1) 4 eggs'],
    ['1 & 1/2 cups flour', '3 cups flour'],
    ['.5 tsp salt', '1 tsp salt'],
  ])('doubles all of %s', (line, result) => {
    expect(scaleLine(line, 2)).toBe(result);
  });

  // More of them, each the same size.
  it.each([
    ['1 (400 g/14 oz) tin beans', '2 (400 g/14 oz) tin beans'],
    ['2 400g tins beans', '4 400g tins beans'],
    ['1-14 oz can beans', '2-14 oz can beans'],
    ['2 tins tomatoes (400 g each)', '4 tins tomatoes (400 g each)'],
    ['4 chicken breasts, about 150 g each', '8 chicken breasts, about 150 g each'],
    ['2 lbs (900 g per joint) pork', '4 lbs (900 g per joint) pork'],
    ['1 kg beef, cut into 50 g pieces', '2 kg beef, cut into 50 g pieces'],
    ['250 ml water (110°F)', '500 ml water (110°F)'],
  ])('keeps the size in %s', (line, result) => {
    expect(scaleLine(line, 2)).toBe(result);
  });

  it.each([
    ['0.25 kg butter', 0.5, '0.125 kg butter'],
    ['1/4 cup oil', 1.5, '⅜ cup oil'],
    ['1/8 tsp cayenne', 0.25, '1/32 tsp cayenne'],
  ])('keeps a small %s close at %s', (line, factor, result) => {
    expect(scaleLine(line, factor)).toBe(result);
  });

  it.each([
    'Salt to taste',
    '20 cm tin',
    '20-cm tin',
    '20 x 30 cm tin',
    '1 inch ginger',
    '180°C oven',
    '180 C oven',
    '00 flour',
    '5-spice powder',
    '1. Flour',
    '80/20 beef',
    '5 spice powder',
    '7up',
    '12 year old whisky',
    '9x13 pan',
    '8 x 4-inch loaf tin',
    '1,5 kg potatoes',
    'A 400 g tin of tomatoes',
    '100% cocoa chocolate',
  ])('leaves %s as written', (line) => {
    expect(scaleLine(line, 2)).toBe(line);
  });

  it('returns the line unchanged at 1', () => {
    expect(scaleLine('  1/2  tsp salt ', 1)).toBe('  1/2  tsp salt ');
  });
});

describe('what the page is told', () => {
  it('knows whether anything scales, and which lines with an amount do not', () => {
    expect(canScale('Salt\n2 eggs')).toBe(true);
    expect(canScale('Salt to taste')).toBe(false);
    expect(canScale(null)).toBe(false);
    expect(['one onion', 'Two 400g tins', '1,5 kg potatoes'].every(staysAsWritten)).toBe(true);
    expect(['2 eggs', 'Salt to taste'].some(staysAsWritten)).toBe(false);
  });

  it('makes a list to shop from', () => {
    expect(shoppingList(['For the sauce:', '• 2 onions', '', '- ½ tsp salt\r', '~200 g flour', '.5 tsp yeast'])).toBe('2 onions\n½ tsp salt\n~200 g flour\n.5 tsp yeast');
    expect(shoppingList(['For the sauce:', ' '])).toBe('');
  });

  it('is quick on a long line', () => {
    const started = Date.now();
    for (const piece of ['~', '1 ', '1/', 'about ', '1 cup ', ' ', '(', '1 to ', 'x 1']) scaleLine(`1 ${piece.repeat(20_000)}`, 2);
    expect(Date.now() - started).toBeLessThan(2000);
  });
});
