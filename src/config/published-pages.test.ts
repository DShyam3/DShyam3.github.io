import { expect, it, vi } from 'vitest';
import { publishedPages } from './published-pages';

const answers = (rows: Record<string, unknown[]>) => vi.fn(async (address: string) =>
  Response.json(rows[/rest\/v1\/(\w+)/.exec(address)![1]])) as unknown as typeof fetch;

it('gives each piece and project its own title, line and picture', async () => {
  const get = answers({
    thoughts: [{ slug: 'a-quiet-week', title: 'A quiet week', line: 'What I kept.', picture: 'https://example.com/a.jpg' }],
    projects: [{ slug: 'lamp', title: 'Lamp', line: null, picture: 'javascript:alert(1)' }],
  });
  const [piece, project] = await publishedPages('https://db.example.com', 'visitor', get);
  expect(piece).toEqual({ path: '/thoughts/a-quiet-week', title: 'A quiet week · Thoughts', description: 'What I kept.', image: 'https://example.com/a.jpg' });
  expect(project).toMatchObject({ path: '/projects/lamp', title: 'Lamp · Projects' });
  expect(project.description.length).toBeGreaterThan(0);
  expect(project.image).toBeUndefined();
});

it('leaves out an address that is not a plain file name', async () => {
  const get = answers({ thoughts: [{ slug: '../index', title: 'No', line: null, picture: null }], projects: [] });
  expect(await publishedPages('https://db.example.com', 'visitor', get)).toEqual([]);
});

it('fails when a table does not answer, so the build can say so', async () => {
  const get = vi.fn(async () => new Response('', { status: 503 })) as unknown as typeof fetch;
  await expect(publishedPages('https://db.example.com', 'visitor', get)).rejects.toThrow('503');
});
