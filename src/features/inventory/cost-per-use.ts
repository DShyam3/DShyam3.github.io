/**
 * What an item has cost for each time it was used, to the nearest penny. Null
 * without a price or a use.
 */
export const costPerUse = (price: number | null | undefined, uses: number): number | null => {
  const pence = Math.round(Number(price ?? 0) * 100);
  return pence > 0 && uses > 0 ? Math.round(pence / uses) / 100 : null;
};
