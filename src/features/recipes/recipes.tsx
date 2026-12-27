import { ChefHat } from 'lucide-react';
import { DetailSection } from '@/components/cards/CardDetailDialog';
import { uploadPhoto } from '@/lib/storage';
import { parseLinkUrl } from '@/collections/link-icons';
import { fetchRecipe } from './recipe-import';
import { CookMode } from './CookMode';
import { recipeFacts, recipeFormErrors } from './recipe-facts';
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
  { key: 'desserts', label: 'Desserts' },
];

export const recipesCollection: CollectionConfig<RecipeRow> = {
  table: 'recipes',
  columns: 'id, title, category, description, image_url, link, is_personal, ingredients, instructions, servings, prep_minutes, cook_minutes, created_at',
  path: '/recipes',
  title: 'Recipes',
  subtitle: 'My dishes',
  noun: { singular: 'Recipe', plural: 'Recipes' },

  searchFields: ['title', 'description'],

  facets: [{ key: 'category', field: 'category', options: CATEGORIES }],

  card: {
    variant: 'media',
    // Food photography, square.
    // Food photography reads better with more room than a square gives.
    aspect: '4 / 5',
    fallbackIcon: ChefHat,
    title: (recipe) => recipe.title,
    subtitle: (recipe) => (recipe.is_personal ? 'My Recipe' : 'Reference Recipe'),
    image: (recipe) => recipe.image_url ?? undefined,
    href: (recipe) => recipe.link ?? undefined,
    excerpt: (recipe) => recipe.description ?? undefined,
    badge: (recipe) => (recipe.is_personal ? 'Personal' : 'Reference'),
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
  ],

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

  renderDetail: (recipe) => (
    <>
      {recipeFacts(recipe) && <p className="text-sm text-muted-foreground">{recipeFacts(recipe)}</p>}
      <CookMode key={recipe.id} recipe={recipe} />
      {recipe.description && (
        <DetailSection label="Description">
          <p className="whitespace-pre-wrap">{recipe.description}</p>
        </DetailSection>
      )}
      {recipe.ingredients && (
        <DetailSection label="Ingredients">
          <p className="whitespace-pre-wrap">{recipe.ingredients}</p>
        </DetailSection>
      )}
      {recipe.instructions && (
        <DetailSection label="Instructions">
          <p className="whitespace-pre-wrap">{recipe.instructions}</p>
        </DetailSection>
      )}
    </>
  ),
};
