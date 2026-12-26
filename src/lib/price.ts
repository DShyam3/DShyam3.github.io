/** A price as typed. Blank is not known, null; undefined is something that is not a price. A share can cost part of a penny. */
export const priceOf = (text: string): number | null | undefined => {
  const clean = text.replace(/[£,\s]/g, '');
  if (clean === '') return null;
  const price = Number(clean);
  return Number.isFinite(price) && price >= 0 ? price : undefined;
};
