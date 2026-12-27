import type { Resolver } from '../_shared/public-address.ts'
import { assertEquals, assertJsonEquals } from '../_shared/test-assert.ts'
import { MAX_LINES, parseRecipe, readRecipe } from './recipe.ts'

const publicResolver: Resolver = (hostname) =>
  hostname === 'internal.example' ? Promise.resolve(['10.0.0.8']) : Promise.resolve(['93.184.215.14'])

const ld = (data: unknown) => `<script type="application/ld+json">${JSON.stringify(data)}</script>`
const parse = (head: string, body = '', url = 'https://cook.example/recipes/soup') =>
  parseRecipe(`<html><head>${head}</head><body>${body}</body></html>`, new URL(url))

Deno.test('a WordPress @graph recipe fills every field, steps numbered', () => {
  // Yoast + WP Recipe Maker shape, trimmed.
  const recipe = parse(ld({
    '@context': 'https://schema.org',
    '@graph': [
      { '@type': 'WebPage', name: 'Tomato Soup - Cook Example' },
      {
        '@type': 'Recipe',
        name: 'Tomato Soup',
        description: 'A quick &amp; easy soup.',
        image: ['https://cook.example/soup-1x1.jpg', 'https://cook.example/soup-16x9.jpg'],
        recipeIngredient: ['2 tbsp olive oil', '1 onion, chopped', '&frac12; tsp salt'],
        recipeInstructions: [
          { '@type': 'HowToStep', text: 'Soften the onion in the oil.' },
          { '@type': 'HowToStep', text: 'Add the tomatoes &amp; simmer for 20 minutes.' },
        ],
      },
    ],
  }))
  assertJsonEquals(recipe, {
    title: 'Tomato Soup',
    description: 'A quick & easy soup.',
    image: 'https://cook.example/soup-1x1.jpg',
    ingredients: ['2 tbsp olive oil', '1 onion, chopped', '½ tsp salt'],
    instructions: ['1. Soften the onion in the oil.', '2. Add the tomatoes & simmer for 20 minutes.'],
    servings: null,
    prepMinutes: null,
    cookMinutes: null,
  })
})

Deno.test('JSON-LD in the body is read, and a prefixed type still counts', () => {
  const recipe = parse('<title>Soup</title>', ld({ '@type': ['schema:Recipe'], name: 'Body Soup', recipeIngredient: ['1 leek'] }))
  assertEquals(recipe.title, 'Body Soup')
  assertJsonEquals(recipe.ingredients, ['1 leek'])
})

Deno.test('sections become unnumbered headings; numbering runs on across them', () => {
  const recipe = parse(ld({
    '@type': 'Recipe',
    name: 'Pie',
    recipeInstructions: [
      { '@type': 'HowToSection', name: 'For the pastry', itemListElement: [{ '@type': 'HowToStep', text: 'Rub in the butter.' }] },
      { '@type': 'HowToSection', name: 'For the filling', itemListElement: [{ '@type': 'HowToStep', text: 'Slice the apples.' }] },
    ],
  }))
  assertJsonEquals(recipe.instructions, ['For the pastry', '1. Rub in the butter.', 'For the filling', '2. Slice the apples.'])
})

Deno.test('one instructions string is split into steps at line breaks; HTML and old numbers go', () => {
  const recipe = parse(ld({
    '@type': 'Recipe',
    name: 'Rice',
    recipeInstructions: '<p>1. Rinse the rice.</p><p>Step 2: Boil <strong>gently</strong>.<br>2 eggs go in last.</p>',
  }))
  assertJsonEquals(recipe.instructions, ['1. Rinse the rice.', '2. Boil gently.', '3. 2 eggs go in last.'])
})

Deno.test('a list item broken over lines stays one step', () => {
  const recipe = parse(ld({ '@type': 'Recipe', name: 'X', recipeInstructions: ['Mix the flour\nand the water.'] }))
  assertJsonEquals(recipe.instructions, ['1. Mix the flour and the water.'])
})

Deno.test('the image is an https URL resolved against the page, from an ImageObject too', () => {
  assertEquals(parse(ld({ '@type': 'Recipe', name: 'X', image: { '@type': 'ImageObject', url: '/img/x.jpg' } })).image, 'https://cook.example/img/x.jpg')
  // The form stores only https images.
  assertEquals(parse(ld({ '@type': 'Recipe', name: 'X', image: 'http://cook.example/x.jpg' })).image, null)
  assertEquals(parse(ld({ '@type': 'Recipe', name: 'X', image: 'javascript:alert(1)' })).image, null)
})

Deno.test('with no Recipe, the page title and description fill in and the lists stay empty', () => {
  const recipe = parse(
    '<title>Granola - Cook Example</title><meta name="description" content="Crunchy.">' + ld({ '@type': 'Article', name: 'Not a recipe' }),
  )
  assertJsonEquals(recipe, { title: 'Granola', description: 'Crunchy.', image: null, ingredients: [], instructions: [], servings: null, prepMinutes: null, cookMinutes: null })
})

Deno.test('a malformed JSON-LD block is skipped, not fatal', () => {
  const recipe = parse('<script type="application/ld+json">{ broken,</script>' + ld({ '@type': 'Recipe', name: 'Still here' }))
  assertEquals(recipe.title, 'Still here')
})

Deno.test('lists are capped', () => {
  const many = Array.from({ length: MAX_LINES + 20 }, (_, i) => `${i} g thing`)
  const recipe = parse(ld({ '@type': 'Recipe', name: 'X', recipeIngredient: many, recipeInstructions: many }))
  assertEquals(recipe.ingredients.length, MAX_LINES)
  assertEquals(recipe.instructions.length, MAX_LINES)
})

Deno.test('readRecipe reads past the head, and refuses a private address before fetching', async () => {
  const seen: string[] = []
  const fetchImpl = ((input: URL | RequestInfo) => {
    seen.push(String(input))
    // Head and body arrive as separate chunks, so a head-only read would stop before the recipe.
    const chunks = ['<html><head><title>Soup</title></head>', `<body>${ld({ '@type': 'Recipe', name: 'Deep Soup' })}</body></html>`]
    const body = new ReadableStream<Uint8Array>({
      pull(controller) {
        const next = chunks.shift()
        if (next === undefined) controller.close()
        else controller.enqueue(new TextEncoder().encode(next))
      },
    })
    return Promise.resolve(new Response(body, { status: 200, headers: { 'content-type': 'text/html; charset=utf-8' } }))
  }) as typeof fetch
  const deps = { fetch: fetchImpl, resolve: publicResolver, signal: new AbortController().signal }

  const read = await readRecipe('https://cook.example/soup', deps)
  assertEquals(read.ok && read.recipe.title, 'Deep Soup')

  const refused = await readRecipe('https://internal.example/soup', deps)
  assertEquals(refused.ok, false)
  assertJsonEquals(seen, ['https://cook.example/soup'])
})

Deno.test('text full of unclosed tags is cleaned in linear time', () => {
  const started = performance.now()
  const hostile = '<'.repeat(40_000)
  parse(ld({ '@type': 'Recipe', name: hostile, recipeIngredient: Array.from({ length: 200 }, () => '<'.repeat(4_000)) }))
  assertEquals(performance.now() - started < 1_000, true)
})

Deno.test('a step with directions and tips inside a section is one numbered step', () => {
  const recipe = parse(ld({
    '@type': 'Recipe',
    name: 'Bread',
    recipeInstructions: [
      {
        '@type': 'HowToSection',
        name: 'For the dough',
        itemListElement: [
          {
            '@type': 'HowToStep',
            name: 'Knead',
            itemListElement: [
              { '@type': 'HowToDirection', text: 'Knead for ten minutes.' },
              { '@type': 'HowToTip', text: 'It should feel smooth.' },
            ],
          },
          { '@type': 'HowToStep', text: 'Leave to rise.' },
        ],
      },
    ],
  }))
  assertJsonEquals(recipe.instructions, ['For the dough', '1. Knead for ten minutes. It should feel smooth.', '2. Leave to rise.'])
})

Deno.test('instructions on a single line are split at sentences, not at decimals or abbreviations', () => {
  const read = (recipeInstructions: string) => parse(ld({ '@type': 'Recipe', name: 'X', recipeInstructions })).instructions
  assertJsonEquals(read('Heat the oven. Mix 1.5 cups of flour. Bake for approx. 20 minutes.'), [
    '1. Heat the oven.',
    '2. Mix 1.5 cups of flour.',
    '3. Bake for approx. 20 minutes.',
  ])
  assertJsonEquals(read('<p>1. Rinse the rice. 2. Boil it. Step 3. Drain.</p>'), ['1. Rinse the rice.', '2. Boil it.', '3. Drain.'])
})

Deno.test('a step of several sentences in a sectioned recipe stays one step', () => {
  const recipe = parse(ld({
    '@type': 'Recipe',
    name: 'Pie',
    recipeInstructions: [
      { '@type': 'HowToSection', name: 'For the filling', itemListElement: [{ '@type': 'HowToStep', text: 'Slice the apples. Add sugar.' }] },
    ],
  }))
  assertJsonEquals(recipe.instructions, ['For the filling', '1. Slice the apples. Add sugar.'])
})

Deno.test('steps wrapped in list items are read, not dropped', () => {
  const recipe = parse(ld({
    '@type': 'Recipe',
    name: 'X',
    recipeInstructions: { '@type': 'ItemList', itemListElement: [{ '@type': 'ListItem', position: 1, item: { '@type': 'HowToStep', text: 'Whisk.' } }] },
  }))
  assertJsonEquals(recipe.instructions, ['1. Whisk.'])
})

Deno.test('an abbreviation before a capital does not split a step', () => {
  const recipe = parse(ld({ '@type': 'Recipe', name: 'X', recipeInstructions: 'Add 1 tsp. Salt lightly. Use Dr. Oetker yeast.' }))
  assertJsonEquals(recipe.instructions, ['1. Add 1 tsp. Salt lightly.', '2. Use Dr. Oetker yeast.'])
})

Deno.test('no step is lost to an odd wrapper or a step that has both text and parts', () => {
  const recipe = parse(ld({
    '@type': 'Recipe',
    name: 'X',
    recipeInstructions: [
      { '@type': 'ListItem', name: 'Whisk.', item: 'https://cook.example/#s1' },
      { '@type': 'HowToStep', text: 'Make the dough.', itemListElement: [{ '@type': 'HowToDirection', text: 'Mix the flour.' }] },
      { '@type': 'HowToStep', name: 'Rest.', itemListElement: [] },
      {
        '@type': 'HowToSection',
        name: 'To finish',
        itemListElement: [{ '@type': 'ListItem', item: { '@type': 'HowToStep', itemListElement: [{ '@type': 'ListItem', item: { '@type': 'HowToDirection', text: 'Bake.' } }] } }],
      },
    ],
  }))
  assertJsonEquals(recipe.instructions, ['1. Whisk.', '2. Make the dough. Mix the flour.', '3. Rest.', 'To finish', '4. Bake.'])
})

Deno.test('servings are a number of people, never an amount of something else or part of a fraction', () => {
  const read = (recipeYield: unknown) => parse(ld({ '@type': 'Recipe', name: 'X', recipeYield })).servings
  const cases: [unknown, number | null][] = [
    [4, 4],
    ['4', 4],
    ['Serves 4.', 4],
    ['4 servings', 4],
    ['4-6 servings', 4],
    ['Serves: 4 to 6', 4],
    ['1 (9-inch) cake, 8 servings', 8],
    [['1 loaf', '10 portions'], 10],
    ['4 servings (1/2 cup each)', 4],
    ['4-6', 4],
    ['Makes 12 cookies', null],
    ['1 loaf', null],
    [['1', '1 loaf'], null],
    ['20cm cake', null],
    ['1-1/2 cups', null],
    ['1-1/2 servings', null],
    ['Serves 1 1/2', null],
    ['Serves 1.5', null],
    ['Serves 1000', null],
    ['1000 servings', null],
    ['0 servings', null],
    [['4', '4 servings'], 4],
    [['A crowd', 'Serves 8'], 8],
    ['1/2 cup', null],
    ['1.5 litres', null],
    ['1,5 litres', null],
    ['.5 litre', null],
    ['1 1/2 cups', null],
    ['1&frac12; litres', null],
    ['2 and ½ pints', null],
    [0, null],
    [4.5, null],
    ['101 biscuits', null],
    ['a few', null],
    [`${' '.repeat(200)}4`, null],
    [undefined, null],
  ]
  for (const [given, expected] of cases) assertEquals(read(given), expected)
})

Deno.test('preparation and cooking durations become whole minutes, and a total becomes neither', () => {
  const read = (prepTime: unknown) => parse(ld({ '@type': 'Recipe', name: 'X', prepTime })).prepMinutes
  const cases: [unknown, number | null][] = [
    ['PT15M', 15],
    ['PT1H30M', 90],
    ['P0DT0H20M', 20],
    ['P0Y0M0DT0H35M0.000S', 35],
    ['P1Y', null],
    ['P2M', null],
    ['PT90M', 90],
    ['P1DT2H', 1_560],
    ['pt5m30s', 6],
    [['', 'PT10M'], 10],
    ['P7D', 10_080],
    ['P7DT1M', null],
    ['PT0M', null],
    ['PT', null],
    ['P', null],
    ['PT1.5H', null],
    ['15M', null],
    ['15 minutes', null],
    [15, null],
    [`PT${'1'.repeat(200)}M`, null],
  ]
  for (const [given, expected] of cases) assertEquals(read(given), expected)

  const both = parse(ld({ '@type': 'Recipe', name: 'X', prepTime: 'PT10M', cookTime: 'PT1H', totalTime: 'PT1H10M' }))
  assertJsonEquals([both.prepMinutes, both.cookMinutes], [10, 60])
  const total = parse(ld({ '@type': 'Recipe', name: 'X', totalTime: 'PT45M' }))
  assertJsonEquals([total.prepMinutes, total.cookMinutes], [null, null])
})
