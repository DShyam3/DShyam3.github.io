import { readFileSync } from 'node:fs';
import { expect, it } from 'vitest';

it('catches every tap while it fades, so none reaches the page behind it', () => {
  const css = readFileSync('src/components/layout/OpeningSequence.css', 'utf8');
  const hidden = /\.screen-hidden\s*\{([^}]*)\}/.exec(css)?.[1];
  expect(hidden).toContain('opacity: 0');
  expect(hidden).not.toMatch(/pointer-events|visibility|display/);
});
