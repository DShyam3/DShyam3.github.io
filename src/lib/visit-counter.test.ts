import { expect, it } from 'vitest';
import { visitToCount } from './visit-counter';

it("keeps the owner's drafts from the visit counter", () => {
  const draft = { url: '/thoughts/an-invented-draft', referrer: '' };
  const after = { url: '/books', referrer: 'https://example.com/thoughts/an-invented-draft' };
  expect(visitToCount(draft, true)).toBe(false);
  expect(visitToCount(after, true)).toBe(false);
  expect(visitToCount(draft, false)).toBe(draft);
  const list = { url: '/thoughts', referrer: '' };
  expect(visitToCount(list, true)).toBe(list);
});
