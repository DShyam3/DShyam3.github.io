import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { expect, it } from 'vitest';

const SRC = join(process.cwd(), 'src');

/** index.css draws every scroll bar. A box that sets its own colour or width makes Chrome ignore that. */
it('leaves the look of scroll bars to index.css', () => {
  const own = (readdirSync(SRC, { recursive: true }) as string[])
    .filter(name => /\.(css|tsx)$/.test(name) && name !== 'index.css')
    .filter(name => /scrollbar-color|scrollbar-width:(?!\s*none)|scrollbarColor|scrollbarWidth|scrollbar-thumb/.test(readFileSync(join(SRC, name), 'utf8')));
  expect(own).toEqual([]);
});
