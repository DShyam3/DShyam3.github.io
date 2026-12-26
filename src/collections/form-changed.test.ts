import { expect, it } from 'vitest';
import { formChanged } from './form-changed';

it('sees typed text, a cleared field and a picked file, and nothing else', () => {
  const opened = { name: 'Lamp', note: '' };
  expect(formChanged(opened, { ...opened })).toBe(false);
  expect(formChanged(opened, { ...opened, note: 'x' })).toBe(true);
  expect(formChanged(opened, { ...opened, name: '' })).toBe(true);
  expect(formChanged(opened, { ...opened, added: 'x' })).toBe(true);
  expect(formChanged(opened, { ...opened }, 1)).toBe(true);
});
