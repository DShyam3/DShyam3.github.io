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
 * The labels name no country for a city, so `countriesAt` says which ones a point is in or beside, its own first:
 * the map's hexes are wide, and Rome's is the Vatican's. Null when there is no point.
 */
export function recipePlace(
  recipe: { place_country: string | null; place_name: string | null },
  labels: PlaceLabel[],
  countriesAt: (lat: number, lon: number) => string[],
): RecipePlace | null {
  const { place_country: country, place_name: name } = recipe;
  if (!country) return null;
  const wanted = name ? plain(name) : '';
  const named = wanted
    ? labels.filter(([kind, label]) => kind === 'city' && plain(label) === wanted)
      .map((label) => ({ label, at: countriesAt(label[2], label[3]).indexOf(country) }))
      .filter(({ at }) => at >= 0)
      .sort((a, b) => a.at - b.at)
    : [];
  const city = named[0]?.label;
  const label = city ?? labels.find(([kind, code]) => kind === 'country' && code === country);
  if (!label) return null;
  const [, found, lat, lon] = label;
  return { id: `${lat},${lon}`, lat, lon, ...(city && { city: found }) };
}
