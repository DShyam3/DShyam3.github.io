import type { CityEntry } from '@/features/travel/useCityMap';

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

type Town = Pick<CityEntry, 'name' | 'ascii' | 'lat' | 'lon' | 'pop'>;

/**
 * Where a recipe's pin goes: its city where one of that name is in its country, else the country's label point.
 * The atlas labels are asked first, then `townsIn` once it has loaded; "Town, Region" is also tried as "Town".
 * The labels name no country for a city, so `countriesAt` says which ones a point is in or beside, its own first:
 * the map's hexes are wide, and Rome's is the Vatican's. Null when there is no point.
 */
export function recipePlace(
  recipe: { place_country: string | null; place_name: string | null },
  labels: PlaceLabel[],
  countriesAt: (lat: number, lon: number) => string[],
  townsIn?: (country: string) => Town[],
): RecipePlace | null {
  const { place_country: country, place_name: name } = recipe;
  if (!country) return null;
  const at = (found: string, lat: number, lon: number) => ({ id: `${lat},${lon}`, lat, lon, city: found });
  for (const wanted of new Set(name ? [plain(name), plain(name.split(',')[0])] : [])) {
    if (!wanted) continue;
    const label = labels.filter(([kind, label]) => kind === 'city' && plain(label) === wanted)
      .map((label) => ({ label, rank: countriesAt(label[2], label[3]).indexOf(country) }))
      .filter(({ rank }) => rank >= 0)
      .sort((a, b) => a.rank - b.rank)[0]?.label;
    if (label) return at(label[1], label[2], label[3]);
    const town = townsIn?.(country)
      .filter((town) => plain(town.name) === wanted || plain(town.ascii) === wanted)
      .sort((a, b) => b.pop - a.pop)[0];
    if (town) return at(town.name, town.lat, town.lon);
  }
  const own = labels.find(([kind, code]) => kind === 'country' && code === country);
  if (!own) return null;
  const [, , lat, lon] = own;
  return { id: `${lat},${lon}`, lat, lon };
}
