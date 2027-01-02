type Dated = { created_at: string; image_url: string };

export const newestFirst = (a: Dated, b: Dated) => Date.parse(b.created_at) - Date.parse(a.created_at);
export const oldestFirst = (a: Dated, b: Dated) => newestFirst(b, a);

/** Latest taken first, by the camera's own clock; photos without a date follow, newest added first. */
export const byDateTaken = (taken: ReadonlyMap<string, string>) => (a: Dated, b: Dated) => {
  const [first, second] = [taken.get(a.image_url) ?? '', taken.get(b.image_url) ?? ''];
  return second.localeCompare(first) || newestFirst(a, b);
};
