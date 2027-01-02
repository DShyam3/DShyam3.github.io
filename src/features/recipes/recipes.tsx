import { ArrowDown, ArrowDownAZ, ChefHat, Clock } from '@/components/ui/icons';
import { uploadPhoto } from '@/lib/storage';
import { parseLinkUrl } from '@/collections/link-icons';
import { byNumber, byText, newestFirst } from '@/collections/sorting';
import { fetchRecipe } from './recipe-import';
import { ScaledRecipe } from './ScaledRecipe';
import { cleanCookedOn, cleanTags, countryName, duration, recipeFormErrors } from './recipe-facts';
import type { CollectionConfig, CollectionRow } from '@/collections/types';

export interface RecipeRow extends CollectionRow {
  title: string;
  description: string | null;
  image_url: string | null;
  link: string | null;
  is_personal: boolean | null;
  ingredients: string | null;
  instructions: string | null;
  category: string;
  servings: number | null;
  prep_minutes: number | null;
  cook_minutes: number | null;
  style: string | null;
  cooked_on: string[] | null;
  tags: string[] | null;
  place_country: string | null;
  place_name: string | null;
  created_at: string;
}

/**
 * The categories that actually exist in the `recipes` table.
 *
 * The old nav filtered on `category` using the values 'personal' and
 * 'reference', but those are not categories at all -- personal-vs-reference is
 * the separate `is_personal` boolean, and `category` holds meal types. Every
 * row has category main|breakfast|desserts, so both tabs matched nothing and
 * only "All" worked. The add dialog compounded it by hardcoding
 * `category: 'main'` regardless of what the user picked.
 */
const CATEGORIES = [
  { key: 'main', label: 'Main' },
  { key: 'breakfast', label: 'Breakfast' },
  { key: 'lunch', label: 'Lunch' },
  { key: 'sides', label: 'Sides' },
  { key: 'snacks', label: 'Snacks' },
  { key: 'desserts', label: 'Desserts' },
  { key: 'drinks', label: 'Drinks' },
  { key: 'sauces', label: 'Sauces' },
];

// Every two-letter code the browser has a name for, once: old codes and groupings are left out.
const LETTERS = [...'ABCDEFGHIJKLMNOPQRSTUVWXYZ'];
const COUNTRIES = LETTERS.flatMap((first) => LETTERS.map((second) => first + second))
  .filter((code) => countryName(code) !== code && !['EU', 'EZ', 'QO', 'UN', 'XA', 'XB', 'ZZ'].includes(code)
    && new Intl.Locale(`und-${code}`).toString() === `und-${code}`)
  .map((code) => ({ key: code, label: countryName(code) }))
  .sort((a, b) => a.label.localeCompare(b.label));

/** Preparation and cooking together; null when neither is known. */
const minutesOf = (recipe: RecipeRow) => (recipe.prep_minutes ?? 0) + (recipe.cook_minutes ?? 0) || null;

export const recipesCollection: CollectionConfig<RecipeRow> = {
  table: 'recipes',
  columns: 'id, title, category, description, image_url, link, is_personal, ingredients, instructions, servings, prep_minutes, cook_minutes, style, cooked_on, tags, place_country, place_name, created_at',
  path: '/recipes',
  title: 'Recipes',
  subtitle: 'My dishes',
  noun: { singular: 'Recipe', plural: 'Recipes' },

  searchFields: ['title', 'description', 'style', 'tags', 'place_name', 'ingredients'],

  facets: [{ key: 'category', field: 'category', options: CATEGORIES }],

  sortOptions: [
    { key: 'newest', label: 'Newest first', icon: ArrowDown, compare: newestFirst },
    { key: 'alphabetical', label: 'A to Z', icon: ArrowDownAZ, compare: byText((recipe) => recipe.title) },
    { key: 'quickest', label: 'Quickest', icon: Clock, compare: byNumber(minutesOf, 'lowest'), has: (recipe) => minutesOf(recipe) !== null },
  ],

  card: {
    variant: 'media',
    // Food photography reads better with more room than a square gives.
    aspect: '4 / 5',
    fallbackIcon: ChefHat,
    title: (recipe) => recipe.title,
    subtitle: (recipe) => {
      const minutes = minutesOf(recipe);
      return minutes ? duration(minutes) : undefined;
    },
    image: (recipe) => recipe.image_url ?? undefined,
    href: (recipe) => recipe.link ?? undefined,
  },

  // Image fields take a pasted URL or an upload; uploads go to the photos
  // bucket, which avoids depending on a third-party URL staying alive.
  uploadFile: uploadPhoto,

  // First, so pasting a recipe's page fills in the fields below it.
  fields: [
    { name: 'link', label: 'Source Link', type: 'url', placeholder: 'https://' },
    { name: 'title', label: 'Title', type: 'text', required: true },
    { name: 'category', label: 'Category', type: 'select', defaultValue: 'main' },
    { name: 'servings', label: 'Serves', type: 'number' },
    { name: 'prep_minutes', label: 'Preparation, minutes', type: 'number' },
    { name: 'cook_minutes', label: 'Cooking, minutes', type: 'number' },
    {
      name: 'is_personal',
      label: 'Whose recipe',
      type: 'select',
      // Left unset, the row keeps the table's default: the owner's own.
      placeholder: 'Mine',
      options: [
        { key: 'true', label: 'Mine' },
        { key: 'false', label: 'From a source' },
      ],
    },
    { name: 'description', label: 'Description', type: 'textarea', rows: 2 },
    { name: 'image_url', label: 'Image URL', type: 'image' },
    {
      name: 'ingredients',
      label: 'Ingredients',
      type: 'textarea',
      rows: 4,
      placeholder: 'One ingredient per line',
    },
    { name: 'instructions', label: 'Instructions', type: 'textarea', rows: 4 },
    { name: 'style', label: 'Style', type: 'text', advanced: true },
    { name: 'cooked_on', label: 'Cooked on', type: 'text', placeholder: 'oven, hob', advanced: true, clean: cleanCookedOn },
    { name: 'tags', label: 'Tags', type: 'text', placeholder: 'quick, vegetarian', advanced: true, clean: cleanTags },
    {
      name: 'place_country',
      label: 'Country',
      type: 'select',
      options: [{ key: 'none', label: 'Not known' }, ...COUNTRIES],
      emptyOption: 'none',
      placeholder: 'Not known',
      advanced: true,
    },
    { name: 'place_name', label: 'Region or city', type: 'text', advanced: true },
  ],
  advancedLabel: 'More',

  validate: recipeFormErrors,

  // A recipe page's own recipe (its schema.org JSON-LD) fills whichever fields
  // are still empty. Read by the links-metadata function, since a browser
  // cannot read another site's page.
  fillFrom: {
    field: 'link',
    fill: (value) => {
      const parsed = parseLinkUrl(value);
      const readable = parsed && (parsed.protocol === 'https:' || parsed.protocol === 'http:');
      return readable ? fetchRecipe(parsed.href) : Promise.resolve(null);
    },
    hint: "Pasting a recipe's link fills in the empty fields from its page.",
    pending: 'Reading the recipe…',
    filled: 'Filled in from the page. Check it before saving.',
    nothing: 'The page gives no recipe details.',
    failed: "Couldn't read that page. Fill in the recipe yourself.",
  },

  // onUpdate is there for the owner alone.
  renderDetail: (recipe, onUpdate) => (
    <>
      {/* The owner's own is the usual case and goes unsaid. */}
      {recipe.is_personal === false && <p className="text-sm text-muted-foreground">Reference recipe</p>}
      <ScaledRecipe key={`${recipe.id}:${recipe.servings}`} recipe={recipe} owner={!!onUpdate} />
    </>
  ),
};
