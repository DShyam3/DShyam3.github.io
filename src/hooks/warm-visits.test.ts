import { afterEach, expect, it, vi } from 'vitest';
import { frequentPages, recordVisit } from './warm-visits';

const pages = ['/books', '/recipes', '/news'];

afterEach(() => vi.unstubAllGlobals());

it('promotes only two repeat destinations per owner and ages old counts', () => {
  const store = new Map<string, string>();
  vi.stubGlobal('localStorage', { getItem: store.get.bind(store), setItem: store.set.bind(store) });
  const visit = (path: string, times = 1) => {
    for (let i = 0; i < times; i++) recordVisit('a', pages, path);
  };
  visit('/books/private');
  expect(store.size).toBe(0);
  visit('/books');
  expect(frequentPages('a', pages)).toEqual([]);
  visit('/news', 3);
  visit('/recipes', 2);
  visit('/books', 15);
  expect(frequentPages('a', pages)).toEqual(['/books', '/news']);
  expect(frequentPages('b', pages)).toEqual([]);
  visit('/books');
  expect(frequentPages('a', pages)).toEqual(['/books']);
});

it('ignores unknown and invalid counts and works without writable storage', () => {
  const getItem = vi.fn().mockReturnValueOnce('{').mockReturnValue('{"extra":9,"/news":-1,"/books":"4","/recipes":99}');
  vi.stubGlobal('localStorage', { getItem, setItem: () => { throw new Error('quota'); } });
  expect(frequentPages('a', pages)).toEqual([]);
  expect(frequentPages('a', pages)).toEqual([]);
  recordVisit('a', pages, '/news');
});
