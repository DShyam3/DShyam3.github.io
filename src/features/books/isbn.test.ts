import { describe, expect, it } from 'vitest';
import { looksLikeIsbn, toIsbn13 } from './isbn';

describe('toIsbn13', () => {
  it.each([
    ['9780306406157', '9780306406157'],
    ['ISBN-13: 978-0-306-40615-7', '9780306406157'],
    ['978 0 306 40615 7', '9780306406157'],
    ['978–0–306–40615–7', '9780306406157'],
    ['0-306-40615-2', '9780306406157'],
    ['ISBN 080442957x', '9780804429573'],
  ])('reads %s', (typed, stored) => expect(toIsbn13(typed)).toBe(stored));

  it('refuses a wrong digit, but knows an ISBN was meant', () => {
    for (const typed of ['9780306406158', '0306406153']) {
      expect(toIsbn13(typed)).toBeNull();
      expect(looksLikeIsbn(typed)).toBe(true);
    }
  });

  it.each(['1984', '', 'Catch-22', '1234567890123', 'The ISBN story'])('leaves the title %s alone', (typed) => {
    expect(looksLikeIsbn(typed)).toBe(false);
    expect(toIsbn13(typed)).toBeNull();
  });
});
