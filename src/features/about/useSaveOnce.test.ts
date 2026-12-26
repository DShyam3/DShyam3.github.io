import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { expect, it, vi } from 'vitest';
import { useSaveOnce } from './useSaveOnce';

/** The hook's own function, drawn once: no test here has a page. */
const saverOf = (save: () => Promise<void>) => {
  let saver: (() => Promise<void>) | undefined;
  const Host = () => { [, saver] = useSaveOnce(true, save); return null; };
  renderToStaticMarkup(createElement(Host));
  return saver!;
};

it('saves once however often Save is pressed', async () => {
  const save = vi.fn(async () => {});
  const press = saverOf(save);
  await Promise.all([press(), press()]);
  await press();
  expect(save).toHaveBeenCalledTimes(1);
});

it('lets a failed save be tried again', async () => {
  const save = vi.fn(async () => {}).mockRejectedValueOnce(new Error('no answer'));
  const press = saverOf(save);
  await press();
  await press();
  expect(save).toHaveBeenCalledTimes(2);
});
