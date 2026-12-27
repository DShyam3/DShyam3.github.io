import { describe, expect, it } from 'vitest';
import { articleSubtitle, finishedLabel, readingFormErrors } from './reading';

describe('articleSubtitle', () => {
  it('says the state until the article is finished', () => {
    expect(articleSubtitle({ status: 'unread', author: 'Ann Example' })).toBe('Unread · by Ann Example');
    expect(articleSubtitle({ status: 'reading', author: null })).toBe('Reading');
    expect(articleSubtitle({ status: 'finished', author: 'Ann Example' })).toBe('by Ann Example');
    expect(articleSubtitle({ status: 'finished', author: null })).toBeUndefined();
  });
});

describe('finishedLabel', () => {
  it('gives the day only for a finished article that has one', () => {
    expect(finishedLabel({ status: 'finished', finished_on: '2026-12-03' })).toBe('Finished 3 Dec 2026');
    expect(finishedLabel({ status: 'finished', finished_on: null })).toBeNull();
    expect(finishedLabel({ status: 'reading', finished_on: '2026-12-03' })).toBeNull();
  });
});

describe('readingFormErrors', () => {
  it('refuses a day that has not come, at a field that is on screen', () => {
    const today = '2026-12-10';
    expect(readingFormErrors({ status: 'finished', finished_on: today }, today)).toBeNull();
    expect(readingFormErrors({ status: 'finished', finished_on: '' }, today)).toBeNull();
    expect(readingFormErrors({ status: 'finished', finished_on: '2026-12-11' }, today)).toHaveProperty('finished_on');
    expect(readingFormErrors({ status: 'finished', finished_on: '12026-12-10' }, today)).toHaveProperty('finished_on');
    expect(readingFormErrors({ status: 'unread', finished_on: '2026-12-11' }, today)).toHaveProperty('status');
  });
});
