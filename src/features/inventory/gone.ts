/** Why something is no longer owned. The keys are what inventory_items.gone_reason holds. */
export const GONE_REASONS: Record<string, string> = {
  sold: 'Sold',
  given: 'Given away',
  broken: 'Broken',
  lost: 'Lost',
  replaced: 'Replaced',
};
