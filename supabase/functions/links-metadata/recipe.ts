import type { PublicFetchDeps } from '../_shared/public-fetch.ts'
import { jsonLdDocuments, ldImages, ldTypes } from '../_shared/json-ld.ts'
import { cleanText, type MetadataError, parseMetadata, readPage, truncate } from './metadata.ts'

/**
 * The recipe a page declares in its schema.org/Recipe JSON-LD, for the
 * Recipes add form to fill in once the owner pastes the page's address.
 * Ingredients come back exactly as the page lists them, one per line: the page
 * holds them as text, so no amount or unit is guessed here. Only these cleaned
 * strings leave this module; the page itself is never stored or passed on.
 */

/** Recipe pages wrap the recipe in ads and comments, and not every site puts its JSON-LD in the head. */
export const MAX_PAGE_BYTES = 3 * 1024 * 1024
const MAX_TITLE = 200
const MAX_DESCRIPTION = 1_000
const MAX_INGREDIENT = 300
const MAX_STEP = 2_000
/** Most ingredients or steps read; a real recipe has far fewer. */
export const MAX_LINES = 100
/** A yield or duration longer than this is not one, and is not searched. */
const MAX_FACT = 100
const MAX_SERVINGS = 100
/** A week. */
const MAX_MINUTES = 10_080

export interface ImportedRecipe {
  title: string | null
  description: string | null
  image: string | null
  ingredients: string[]
  instructions: string[]
  servings: number | null
  prepMinutes: number | null
  cookMinutes: number | null
}

export type RecipeRead = { ok: true; recipe: ImportedRecipe } | { ok: false; reason: MetadataError }

/** Fetches `url` (every hop through the address rules) and reads its recipe. */
export async function readRecipe(url: string, deps: PublicFetchDeps): Promise<RecipeRead> {
  const page = await readPage(url, deps, MAX_PAGE_BYTES, false)
  if (!page.ok) return page
  return { ok: true, recipe: parseRecipe(page.html, page.pasted, page.final) }
}

/**
 * The page's recipe. With no Recipe in its JSON-LD, the title and description
 * are the page's own (as a pasted link would get) and the lists are empty.
 */
export function parseRecipe(html: string, pasted: URL, final: URL = pasted): ImportedRecipe {
  const recipe = findRecipe(jsonLdDocuments(html))
  const page = parseMetadata(html, pasted, final)
  if (!recipe) return { title: page.name, description: page.description, image: null, ingredients: [], instructions: [], servings: null, prepMinutes: null, cookMinutes: null }

  const title = oneLine(recipe.name)
  const description = oneLine(recipe.description)
  const ingredients = strings(recipe.recipeIngredient ?? recipe.ingredients)
    .slice(0, MAX_LINES)
    .flatMap(lines)
    .slice(0, MAX_LINES)
    .map((line) => truncate(line, MAX_INGREDIENT))

  let number = 0
  const instructions = steps(recipe.recipeInstructions, 0)
    .slice(0, MAX_LINES)
    .map((step) => step.heading
      ? truncate(step.text, MAX_TITLE)
      : `${++number}. ${truncate(step.text.replace(STEP_NUMBER, ''), MAX_STEP)}`)

  return {
    title: title ? truncate(title, MAX_TITLE) : page.name,
    description: description ? truncate(description, MAX_DESCRIPTION) : page.description,
    image: ldImages(recipe.image).map((value) => httpsUrl(value, final)).find(Boolean) ?? null,
    ingredients,
    instructions,
    servings: servings(recipe.recipeYield),
    // totalTime is not read: a total is neither of these.
    prepMinutes: minutes(recipe.prepTime),
    cookMinutes: minutes(recipe.cookTime),
  }
}

const inRange = (value: number, max: number) => (Number.isInteger(value) && value >= 1 && value <= max ? value : null)

/** A value or a list of them, long strings dropped before anything searches them. */
function facts(value: unknown): unknown[] {
  return (Array.isArray(value) ? value.slice(0, MAX_LINES) : [value])
    .filter((item) => typeof item !== 'string' || item.length <= MAX_FACT)
}

/** Not the start of "1/2", "1.5", "1 1/2" or "1½". */
const WHOLE = String.raw`(?!\s*\d*\s*[/⁄¼-¾⅐-⅞]|[.,]?\d)`
/** "Serves 4", "4 servings", "4-6 people": an amount said to be a number of people. */
const SERVES = new RegExp(String.raw`\b(?:serves|feeds|servings?|portions?)\s*:?\s*(\d{1,3})${WHOLE}`, 'i')
const PEOPLE = /(?<![\d.,/⁄¼-¾⅐-⅞-])(\d{1,3})(?:\s*(?:[-–]|to)\s*\d{1,3})?\s*(?:servings?|portions?|people|persons?)\b/i
const BARE = /^(\d{1,3})(?:\s*(?:[-–]|to)\s*\d{1,3})?$/

/**
 * How many a recipeYield says it serves. A number alone is taken as people only
 * when nothing beside it says otherwise: "1 loaf" and "20cm cake" serve nobody knows.
 */
function servings(value: unknown): number | null {
  const entries = facts(value).map((item) => (typeof item === 'number' ? String(item) : oneLine(item))).filter((text) => text !== null)
  const said = entries.map((text) => PEOPLE.exec(text) ?? SERVES.exec(text)).find(Boolean)
  const found = said ?? (entries.every((text) => BARE.test(text)) ? BARE.exec(entries[0] ?? '') : null)
  return found ? inRange(Number(found[1]), MAX_SERVINGS) : null
}

/** An ISO 8601 duration of days, hours, minutes and seconds; some sites write "P0Y0M0DT0H35M0.000S". */
const DURATION = /^P(?:0+Y)?(?:0+M)?(?:(\d+)D)?(?:T(?:(\d+)H)?(?:(\d+)M)?(?:(\d+(?:\.\d+)?)S)?)?$/i

/** A prepTime or cookTime in whole minutes, seconds rounded up. */
function minutes(value: unknown): number | null {
  for (const item of facts(value)) {
    const found = typeof item === 'string' ? DURATION.exec(item.trim()) : null
    if (!found) continue
    const [days, hours, mins, seconds] = found.slice(1).map((part) => Number(part ?? 0))
    const total = inRange(days * 1_440 + hours * 60 + mins + Math.ceil(seconds / 60), MAX_MINUTES)
    if (total) return total
  }
  return null
}

/** The first Recipe node, however deeply @graph, mainEntity or a list nests it. */
function findRecipe(node: unknown, depth = 0): Record<string, unknown> | null {
  if (depth > 6 || !node || typeof node !== 'object') return null
  const children = Array.isArray(node) ? node : Object.values(node)
  if (!Array.isArray(node) && ldTypes(node as Record<string, unknown>).includes('Recipe')) {
    return node as Record<string, unknown>
  }
  for (const child of children) {
    const found = findRecipe(child, depth + 1)
    if (found) return found
  }
  return null
}

/** "Step 3:", "3." or "3)" a page already put before a step; "2 eggs" is not one. */
const STEP_NUMBER = /^(step\s*\d+\s*[.):-]?|\d+\s*[.):])\s+/i

type Step = { text: string; heading: boolean }

/**
 * recipeInstructions in any of the shapes sites use: one string (one step per
 * line, or per sentence when it is all on one), a list of strings, HowToStep objects, or HowToSection objects whose
 * name becomes an unnumbered heading over their steps.
 */
function steps(value: unknown, depth: number): Step[] {
  if (depth > 8 || value === null || value === undefined) return []
  if (typeof value === 'string') {
    const found = lines(value)
    // A list item is one step even when the page broke it over lines.
    if (depth > 0) return step(found.join(' '))
    // A whole method on one line is split at its sentences.
    return (found.length === 1 ? sentences(found[0]) : found).flatMap(step)
  }
  if (Array.isArray(value)) return value.flatMap((item) => steps(item, depth + 1))
  if (typeof value !== 'object') return []
  const object = value as Record<string, unknown>
  // An ItemList wraps each step in a ListItem.
  if (object.item && typeof object.item === 'object') {
    const wrapped = steps(object.item, depth + 1)
    if (wrapped.length > 0) return wrapped
  }
  if (object.itemListElement !== undefined) {
    const inner = steps(object.itemListElement, depth + 1)
    // A step's own parts (directions, tips) are one step, not a section of steps.
    if (ldTypes(object).includes('HowToStep')) {
      const whole = oneLine(object.text) ?? ''
      const parts = inner.map((part) => part.text).filter((part) => !whole.includes(part))
      return step([whole, ...parts].filter(Boolean).join(' ') || (oneLine(object.name) ?? ''))
    }
    const name = oneLine(object.name)
    return name && inner.length > 0 ? [{ text: name, heading: true }, ...inner] : inner
  }
  return step(oneLine(object.text) ?? oneLine(object.name) ?? '')
}

const step = (text: string): Step[] => (text ? [{ text, heading: false }] : [])

const SENTENCES = new Intl.Segmenter('en', { granularity: 'sentence' })
/** A page's own "2.", or an abbreviation that a capital may follow: neither ends a sentence. */
const NOT_AN_END = /^(step\s*)?\d+\s*[.):]\s*$|\b(tsp|tbsp|oz|lb|deg|approx|dr)\.\s*$/i

/** A line's sentences. */
function sentences(line: string): string[] {
  const found: string[] = []
  let held = ''
  for (const { segment } of SENTENCES.segment(line)) {
    held += segment
    if (!NOT_AN_END.test(segment)) {
      found.push(held.trim())
      held = ''
    }
  }
  return held ? [...found, held.trim()] : found
}

/** Strings in a value that should hold one or a list of them. */
function strings(value: unknown): string[] {
  if (typeof value === 'string') return [value]
  return Array.isArray(value) ? value.filter((item): item is string => typeof item === 'string') : []
}

/**
 * A JSON-LD text value as clean lines: a <br> or the end of a block element
 * ends a line, other tags go, entities are decoded, blank lines are dropped.
 */
function lines(value: string): string[] {
  return value
    .replace(/<br\s*\/?>|<\/(p|li|div|h[1-6])\s*>/gi, '\n')
    // Inline tags ("<strong>gently</strong>.") leave no gap.
    .replace(/<[^<>]*>/g, '')
    .split(/\r?\n/)
    // Decoding can surface an escaped tag ("&lt;p&gt;"); it goes too.
    .map((line) => cleanText(cleanText(line).replace(/<[^<>]*>/g, '')))
    .filter(Boolean)
}

/** A text value as one line, or null when it holds none. */
function oneLine(value: unknown): string | null {
  return typeof value === 'string' ? lines(value).join(' ') || null : null
}

/** `value` as an absolute https URL against `base`, or null: the form stores only https images. */
function httpsUrl(value: string, base: URL): string | null {
  try {
    const url = new URL(value.trim(), base)
    return url.protocol === 'https:' ? url.href : null
  } catch {
    return null
  }
}
