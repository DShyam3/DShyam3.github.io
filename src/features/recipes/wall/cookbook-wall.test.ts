import { describe, expect, it } from 'vitest';
import { LOOSE, sortIntoBooks, standing } from './cookbook-wall';

const book = (id: string) => ({ id, name: id, color: 'sage', book_id: null });
const entry = (recipe_id: string, recipe_book_id: string) => ({ recipe_id, recipe_book_id });
const recipes = [{ id: 'soup' }, { id: 'bread' }, { id: 'tart' }];
const ids = (wall: ReturnType<typeof sortIntoBooks>) => wall.map(({ id, recipes: held }) => [id, held.map((r) => r.id)]);

describe('the cookbook wall', () => {
  it('puts a recipe in every book it is in, and the rest loose and last', () => {
    const wall = sortIntoBooks([book('a'), book('b')], [entry('soup', 'a'), entry('soup', 'b'), entry('bread', 'gone')], recipes, recipes);
    expect(ids(wall)).toEqual([['a', ['soup']], ['b', ['soup']], [LOOSE, ['bread', 'tart']]]);
  });

  it('has no loose pages when every recipe has a book', () => {
    const wall = sortIntoBooks([book('a')], recipes.map((r) => entry(r.id, 'a')), recipes, recipes);
    expect(wall.map((b) => b.id)).toEqual(['a']);
  });

  it('hides a book left with none only while narrowed', () => {
    const wall = sortIntoBooks([book('a'), book('b')], [entry('soup', 'a')], [{ id: 'soup' }], recipes);
    expect(standing(wall, true).map((b) => b.id)).toEqual(['a']);
    expect(standing(wall, false).map((b) => b.id)).toEqual(['a', 'b', LOOSE]);
  });

  it('shows everything as loose pages when there are no books to read', () => {
    expect(ids(sortIntoBooks([], [], recipes, recipes))).toEqual([[LOOSE, ['soup', 'bread', 'tart']]]);
  });
});
