import { vi } from 'vitest';

// The tax rules in force follow the date, so tests run on a fixed one: figures for 2026/27 stay right after 6 April 2027.
// TEST_DATE=2027-04-06 runs them on another day, to see what a new tax year changes.
vi.setSystemTime(new Date(`${process.env.TEST_DATE ?? '2026-12-24'}T12:00:00`));
