import { describe, expect, it } from 'vitest';
import { bookAt, progressOf, shapeOf, surnameOf, thicknessOf } from './shelf-shape';

describe('a book on the shelf', () => {
  it('is as thick as its pages say, inside limits, and middling when they are not known', () => {
    expect(thicknessOf(1)).toBe(1.75);
    expect(thicknessOf(600)).toBeGreaterThan(thicknessOf(300));
    expect(thicknessOf(30000)).toBe(4.75);
    expect(thicknessOf(null)).toBe(thicknessOf(undefined));
    expect(thicknessOf(null)).toBeGreaterThan(thicknessOf(150));
  });
  it('keeps its looks', () => {
    const book = { id: 'one', title: 'An Invented Book' };
    expect(shapeOf(book)).toEqual(shapeOf({ ...book }));
  });
  it('is signed with a last name', () => {
    expect(surnameOf('Ann Example, Cy Sample')).toBe('Example');
    expect(surnameOf('Ann Example and Cy Sample')).toBe('Example');
    expect(surnameOf('Various')).toBe('Various');
    expect(surnameOf()).toBe('');
  });
});

describe('the book in reach', () => {
  const widths = Array.from({ length: 200 }, (_, i) => thicknessOf(120 + i * 7));
  it('is the first at one end and the last at the other, past them too', () => {
    expect([-1, 0].map((at) => bookAt(at, widths))).toEqual([0, 0]);
    expect([1, 2].map((at) => bookAt(at, widths))).toEqual([199, 199]);
    expect(bookAt(0.5, [2])).toBe(0);
  });
  it('is the one that was scrolled to', () => {
    widths.forEach((_, i) => expect(bookAt(progressOf(i, widths), widths)).toBe(i));
  });
});
