import { describe, expect, it, vi } from 'vitest';
import { londonToday, piecePages, pieceState, slugOf } from './piece';
import { thoughtsCollection } from './thoughts';

vi.mock('@/integrations/supabase/client', () => ({ supabase: {} }));

describe('slugOf', () => {
  it('makes an address of a title', () => {
    expect(slugOf("  What I'd keep: a café, 2 books! ")).toBe('what-id-keep-a-cafe-2-books');
    expect(slugOf('already-an-address')).toBe('already-an-address');
    expect(slugOf('…!?')).toBe('');
  });

  it('stays within what the table takes, with no hyphen left hanging', () => {
    const long = slugOf(`${'a'.repeat(99)} bcd`);
    expect(long).toBe('a'.repeat(99));
    expect(long).toMatch(/^[a-z0-9]+(-[a-z0-9]+)*$/);
  });
});

it('turns the day at midnight in the UK, summer time included', () => {
  expect(londonToday(new Date('2027-07-01T23:30:00Z'))).toBe('2027-07-02');
  expect(londonToday(new Date('2027-01-01T23:30:00Z'))).toBe('2027-01-01');
});

it('tells a draft and a waiting piece from a published one', () => {
  expect(pieceState(null, '2027-01-02')).toBe('draft');
  expect(pieceState('2027-01-03', '2027-01-02')).toBe('scheduled');
  expect(pieceState('2027-01-02', '2027-01-02')).toBeNull();
});

describe('the form', () => {
  const clean = thoughtsCollection.fields.find((field) => field.name === 'slug')!.clean!;
  it('takes the address from the title when none is typed', () => {
    expect(clean('', { title: 'Small rooms' })).toBe('small-rooms');
    expect(clean('My Own', { title: 'Small rooms' })).toBe('my-own');
  });

  it('refuses an address that is another page, or none at all', () => {
    expect(thoughtsCollection.validate!({ title: 'Money Hub', slug: '' })).toHaveProperty('slug');
    expect(thoughtsCollection.validate!({ title: '…', slug: '' })).toHaveProperty('slug');
    expect(thoughtsCollection.validate!({ title: 'Small rooms', slug: '' })).toBeNull();
  });
});

it('gives a build only the addresses that are safe as file names, with words for a preview', () => {
  const row = (slug: string, excerpt: string | null = null) => ({ slug, title: 'Small <rooms>', excerpt });
  expect(piecePages([row('small-rooms', ' A first line. '), row('no-words'), row('../index'), row(''), row('money-hub')], 'Essays.')).toEqual([
    { path: '/thoughts/small-rooms', title: 'Small <rooms> · Thoughts', description: 'A first line.' },
    { path: '/thoughts/no-words', title: 'Small <rooms> · Thoughts', description: 'Essays.' },
  ]);
});
