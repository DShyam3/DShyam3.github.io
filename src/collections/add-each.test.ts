import { describe, expect, it, vi } from 'vitest';
import { addEach } from './add-each';

const file = (name: string) => new File(['x'], name);

function run(files: File[], uploads: WeakMap<File, string>, { badUpload = '', badRow = '', lostAnswer = '' } = {}, rows: string[] = []) {
  const upload = vi.fn(async (f: File) => {
    if (f.name === badUpload) throw new TypeError('Failed to fetch');
    return `url:${f.name}`;
  });
  const done: string[] = [];
  const result = addEach(files, uploads, {
    start: () => {},
    upload,
    recorded: async (url) => rows.includes(url),
    add: async (url) => {
      if (url === `url:${badRow}`) throw new Error('refused');
      rows.push(url);
      if (url === `url:${lostAnswer}`) throw new Error('no answer');
    },
    added: (f) => done.push(f.name),
  });
  return { result, upload, done, rows };
}

describe('addEach', () => {
  const [a, b, c] = [file('a'), file('b'), file('c')];

  it('carries on past a failure, and a retry does only that file', async () => {
    const uploads = new WeakMap<File, string>();
    const first = run([a, b, c], uploads, { badUpload: 'b' });
    expect([...await first.result]).toEqual([[b, 'No connection']]);
    expect(first.done).toEqual(['a', 'c']);

    const second = run([b], uploads, {}, first.rows);
    expect((await second.result).size).toBe(0);
    expect(second.upload).toHaveBeenCalledTimes(1);
    expect(second.rows).toEqual(['url:a', 'url:c', 'url:b']);
  });

  it('reuses the upload when only the row failed', async () => {
    const uploads = new WeakMap<File, string>();
    const first = run([a], uploads, { badRow: 'a' });
    expect((await first.result).get(a)).toBe('Uploaded, not saved');

    const second = run([a], uploads, {}, first.rows);
    await second.result;
    expect(second.upload).not.toHaveBeenCalled();
    expect(second.rows).toEqual(['url:a']);
  });

  it('adds nothing twice when a row was saved but its answer was lost', async () => {
    const uploads = new WeakMap<File, string>();
    const first = run([a], uploads, { lostAnswer: 'a' });
    expect((await first.result).size).toBe(1);

    const second = run([a], uploads, {}, first.rows);
    expect((await second.result).size).toBe(0);
    expect(second.done).toEqual(['a']);
    expect(second.rows).toEqual(['url:a']);
  });
});
