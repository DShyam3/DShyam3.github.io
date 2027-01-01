/** A row of /data/atlas-labels.json; a country's name is its two-letter code. */
export type PlaceLabel = [kind: string, name: string, lat: number, lon: number, minZoom: number];

export interface RecipePlace {
  /** The same for every recipe that lands on the same point. */
  id: string;
  lat: number;
  lon: number;
  /** The city found; absent where the point is the country's own. */
  city?: string;
}

const plain = (name: string) => name.normalize('NFD').replace(/\p{Diacritic}/gu, '').trim().toLowerCase();

/**
 * Where a recipe's pin goes: its city where one of that name is in its country, else the country's label point.
 * The labels name no country for a city, so `countryAt` says which one a point is in. Null when there is no point.
 */
export function recipePlace(
  recipe: { place_country: string | null; place_name: string | null },
  labels: PlaceLabel[],
  countryAt: (lat: number, lon: number) => string | undefined,
): RecipePlace | null {
  const { place_country: country, place_name: name } = recipe;
  if (!country) return null;
  const wanted = name ? plain(name) : '';
  const city = wanted
    ? labels.find(([kind, label, lat, lon]) => kind === 'city' && plain(label) === wanted && countryAt(lat, lon) === country)
    : undefined;
  const label = city ?? labels.find(([kind, code]) => kind === 'country' && code === country);
  if (!label) return null;
  const [, found, lat, lon] = label;
  return { id: `${lat},${lon}`, lat, lon, ...(city && { city: found }) };
}
