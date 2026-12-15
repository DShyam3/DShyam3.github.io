import type { CityIdentity } from './journal-types';

type Country = { code: string; name: string; capitals?: string[] };

export function placeKey(value: string) {
    return value.trim().normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();
}

/** Search only cities already visible to this viewer. The full catalogue is for adding a city. */
export function searchPlaces(query: string, countries: Country[], cities: CityIdentity[], visited: Set<string>) {
    const key = placeKey(query);
    if (!key) return [];
    const results: { country: Country; city?: CityIdentity; rank: number }[] = [];
    const byCode = new Map(countries.map(country => [country.code, country]));
    for (const country of countries) {
        const name = placeKey(country.name);
        const code = placeKey(country.code);
        const capitals = country.capitals?.map(placeKey) ?? [];
        if (!name.includes(key) && !code.includes(key) && !capitals.some(capital => capital.includes(key))) continue;
        const rank = name === key || code === key ? 0 : capitals.includes(key) ? 2 : name.startsWith(key) ? 3 : 5;
        results.push({ country, rank });
    }
    for (const city of cities) {
        const name = placeKey(city.city_name);
        const country = byCode.get(city.country_code);
        if (country && name.includes(key)) results.push({ country, city, rank: name === key ? 1 : name.startsWith(key) ? 3 : 5 });
    }
    return results.sort((a, b) => a.rank - b.rank
        || Number(visited.has(b.country.code)) - Number(visited.has(a.country.code))
        || (a.city?.city_name ?? a.country.name).localeCompare(b.city?.city_name ?? b.country.name));
}
