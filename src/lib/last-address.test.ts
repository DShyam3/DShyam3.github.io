import { afterAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { appAddress, asksForMore, mayKeep, pageOf, rememberAddress, tabAddress, viewOf } from './last-address';
import { remember } from './remember';

const kept = new Map<string, string>();
vi.stubGlobal('localStorage', {
  getItem: (key: string) => kept.get(key) ?? null,
  setItem: (key: string, value: string) => { kept.set(key, value); },
  removeItem: (key: string) => { kept.delete(key); },
});
afterAll(() => vi.unstubAllGlobals());
beforeEach(() => kept.clear());

describe('where the menus go', () => {
  it('opens an app on the page it was left on, with its view', () => {
    rememberAddress('/watchlist/library', '?shelf=watching');
    rememberAddress('/watchlist/finished', '?sort=recent&type=tv');
    expect(appAddress('/watchlist', '/travel')).toBe('/watchlist/finished?sort=recent&type=tv');
    expect(appAddress('/travel', '/watchlist')).toBe('/travel');
  });

  it('goes to the bare address of the app already open', () => {
    rememberAddress('/watchlist/finished', '?sort=recent');
    expect(appAddress('/watchlist', '/watchlist/finished')).toBe('/watchlist');
    expect(appAddress('/watchlist', '/watchlist')).toBe('/watchlist');
  });

  it('keeps each tab of an app apart', () => {
    rememberAddress('/watchlist/library', '?shelf=watching');
    rememberAddress('/watchlist/finished', '?sort=recent');
    expect(tabAddress('/watchlist/library', '/watchlist/finished')).toBe('/watchlist/library?shelf=watching');
    expect(tabAddress('/watchlist/finished', '/watchlist/finished')).toBe('/watchlist/finished');
    expect(tabAddress('/watchlist/diary', '/watchlist/finished')).toBe('/watchlist/diary');
  });

  it('falls back to the app itself when the page has gone, or was never one of its own', () => {
    for (const address of ['/watchlist/gone?sort=recent', '/travel', '//elsewhere.example', 'nonsense']) {
      remember('app:watchlist', address);
      expect(appAddress('/watchlist', '/')).toBe('/watchlist');
    }
    remember('page:/watchlist/library', '/watchlist/finished');
    expect(tabAddress('/watchlist/library', '/watchlist')).toBe('/watchlist/library');
  });
});

describe('what is kept', () => {
  it('leaves out what opens or does something once', () => {
    expect(viewOf('/watchlist/library', '?shelf=watching&title=movie-7')).toBe('?shelf=watching');
    rememberAddress('/finance/today', '?log=scores');
    rememberAddress('/finance/settings/connections', '?code=a&state=b&scope=c');
    expect(appAddress('/finance', '/')).toBe('/finance/settings/connections');
    expect(tabAddress('/finance/today', '/')).toBe('/finance/today');
  });

  it('comes back to Plan as it was left, not to the part a link asked for', () => {
    rememberAddress('/finance/plan/retirement', '');
    expect(appAddress('/finance', '/')).toBe('/finance/plan');
    expect(tabAddress('/finance/plan', '/')).toBe('/finance/plan');
    expect(pageOf('/finance/plan/retirement')).toBe('/finance/plan');
    expect(pageOf('/finance/spending/budget')).toBe('/finance/spending/budget');
  });

  it('tells a link that asks for something from a view, an open title or a search', () => {
    expect(asksForMore('/finance/spending/transactions', '?category=food&from=2026-12-01')).toBe(true);
    expect(asksForMore('/finance/wealth/accounts', '?log=scores')).toBe(true);
    expect(asksForMore('/finance/spending/transactions', '?kind=out&from=2026-12-01&to=2026-12-31')).toBe(false);
    expect(asksForMore('/watchlist/library', '?shelf=watching&title=movie-7&q=words&in=shelf')).toBe(false);
    expect(asksForMore('/books', '?category=reading&open=one')).toBe(false);
    expect(viewOf('/books', '?category=reading&open=one')).toBe('?category=reading');
    expect(asksForMore('/travel', '?view=trips&trip=t1&item=i1')).toBe(false);
    expect(asksForMore('/travel', '?country=XA&city=XA%3A1%2C2')).toBe(false);
    expect(viewOf('/travel', '?view=trips&item=i1&city=XA%3A1%2C2')).toBe('?view=trips');
  });

  it('never stores typed words, a name or an amount', () => {
    rememberAddress('/watchlist/library', '?shelf=watching&type=all&q=secretword&in=shelf');
    rememberAddress('/links', '?category=websites&q=secretword');
    rememberAddress('/finance/spending/transactions', '?q=secretword&shop=secretword&category=secretword&kind=out&from=2026-01-01&amount=secretword');
    rememberAddress('/finance/spending/cash-flow', '?range=6&made-up=secretword');
    expect([...kept.values()].join()).not.toContain('secretword');
    expect(tabAddress('/watchlist/library', '/')).toBe('/watchlist/library?shelf=watching&type=all');
    expect(appAddress('/links', '/')).toBe('/links?category=websites');
    expect(tabAddress('/finance/spending/transactions', '/')).toBe('/finance/spending/transactions?kind=out&from=2026-01-01');
    expect(appAddress('/finance', '/')).toBe('/finance/spending/cash-flow?range=6');
  });

  it('knows every view choice a page keeps in the address', () => {
    const files = import.meta.glob<string>('/src/{features,collections}/**/*.{ts,tsx}', { query: '?raw', import: 'default', eager: true });
    const keys = Object.values(files).flatMap((file) => [...file.matchAll(/use(?:Choice|Shown)(?:<[^(]*>)?\(\s*'([^']+)'/g)].map((found) => found[1]));
    expect(keys.length).toBeGreaterThan(30);
    expect(keys.filter((key) => !viewOf('/', `?${key}=x`))).toEqual([]);
  });

  it('keeps no page that does not exist, and never the sign-in page', () => {
    expect(mayKeep('/watchlist/finished', false)).toBe(true);
    expect(mayKeep('/watchlist/gone', true)).toBe(false);
    expect(mayKeep('/nowhere', true)).toBe(false);
    expect(mayKeep('/auth', true)).toBe(false);
  });

  it('keeps nothing private for a visitor who is not signed in', () => {
    expect(mayKeep('/finance/spending', false)).toBe(false);
    expect(mayKeep('/finance/spending', true)).toBe(true);
    expect(mayKeep('/dev', false)).toBe(false);
  });
});
