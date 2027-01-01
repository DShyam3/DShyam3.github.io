import type { NavigateFunction } from 'react-router-dom';

/** The part of an address that names the open record. An id, never a title: the address outlives the visit. */
const KEY = 'open';

export const recordIn = (search: string): string | null => new URLSearchParams(search).get(KEY);

/** Where one record of a list app opens, from anywhere on the site. */
export const recordAddress = (path: string, id: string): string => `${path}?${new URLSearchParams({ [KEY]: id })}`;

/** The page of a record that has one. */
export const pageAddress = (path: string, slug: string): string => `${path}/${slug}`;

const addressWith = (id: string | null) => {
  const params = new URLSearchParams(window.location.search);
  if (id) params.set(KEY, id);
  else params.delete(KEY);
  return { search: params.toString() };
};

const pageState = () => (window.history.state?.usr ?? {}) as Record<string, unknown>;

/** Opens a record over the page it is on, with a Back step that closes it. */
export function openRecord(navigate: NavigateFunction, id: string): void {
  const before = recordIn(window.location.search);
  if (before === id) return;
  navigate(addressWith(id), {
    replace: before !== null,
    state: { ...pageState(), recordEntry: before === null || !!pageState().recordEntry },
  });
}

/** Closes it: the step back that opening added, or, for one a link opened, the list it belongs to. */
export function closeRecord(navigate: NavigateFunction, id: string): void {
  // Another record, or another page, has the address by now.
  if (recordIn(window.location.search) !== id) return;
  if (pageState().recordEntry) navigate(-1);
  else navigate(addressWith(null), { replace: true, state: pageState() });
}
