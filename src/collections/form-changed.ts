import type { FormValues } from './types';

/** Whether closing the form would lose something: a field that no longer holds what it opened with, or a picked file. */
export const formChanged = (opened: FormValues, current: FormValues, pickedFiles = 0): boolean =>
  pickedFiles > 0 || Object.keys(current).some((name) => (current[name] ?? '') !== (opened[name] ?? ''));
