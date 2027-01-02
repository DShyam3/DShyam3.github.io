import { expect, it } from 'vitest';
import { recordPages } from './record-pages';
import { resolveRouteMeta } from './route-meta';

const row = (slug: string, line: string | null = null, picture: string | null = null) => ({ slug, title: 'Small <rooms>', line, picture });

it('gives a build only the addresses that are safe as file names, with words and a picture for a preview', () => {
  const thoughts = { path: '/thoughts', title: 'Thoughts', description: 'Essays.' };
  const rows = [row('small-rooms', ' A first line. ', 'https://example.com/a.jpg'), row('no-words', null, 'javascript:alert(1)'), row('../index'), row(''), row('index'), row('money-hub')];
  expect(recordPages(rows, thoughts, new Set(['/thoughts/money-hub']))).toEqual([
    { path: '/thoughts/small-rooms', title: 'Small <rooms> · Thoughts', description: 'A first line.', image: 'https://example.com/a.jpg' },
    { path: '/thoughts/no-words', title: 'Small <rooms> · Thoughts', description: 'Essays.' },
  ]);
});

it('names a page as the open piece or project does', () => {
  expect([resolveRouteMeta('/thoughts').title, resolveRouteMeta('/projects').title]).toEqual(['Thoughts', 'Projects']);
});
