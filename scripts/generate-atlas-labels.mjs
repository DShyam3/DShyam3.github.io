// Public-domain Natural Earth. Cache the three GeoJSON extracts beside generate-hex-map.mjs's inputs.
import { readFile, writeFile } from 'node:fs/promises';

async function rows(source) {
    const file = new URL(`../.cache/ne_${source}.geojson`, import.meta.url);
    const data = await readFile(file, 'utf8').catch(async () => {
        const response = await fetch(`https://raw.githubusercontent.com/nvkelso/natural-earth-vector/master/geojson/ne_${source}.geojson`);
        if (!response.ok) throw new Error(`Could not load ${source}`);
        return response.text();
    });
    return JSON.parse(data).features.map(feature => feature.properties);
}

const [countries, cities, peaks] = await Promise.all([
    rows('50m_admin_0_countries'), rows('10m_populated_places_simple'), rows('50m_geography_regions_elevation_points'),
]);
const labels = [];
function add(kind, name, lat, lon, zoom) {
    if (name && Number.isFinite(lat) && Number.isFinite(lon)) {
        labels.push([kind, name, +lat.toFixed(4), +lon.toFixed(4), zoom]);
    }
}

for (const c of countries) {
    if (/^[A-Z]{2}$/.test(c.ISO_A2_EH)) add('country', c.ISO_A2_EH, c.LABEL_Y, c.LABEL_X, c.MIN_LABEL);
}
for (const p of peaks) {
    if (p.featurecla === 'mountain') add('peak', p.name_en || p.name, p.lat_y, p.long_x, p.min_zoom);
}
for (const c of cities) {
    if (c.min_zoom <= 5.6 || c.adm0cap || c.pop_max > 500000) add('city', c.name, c.latitude, c.longitude, c.min_zoom);
}
labels.sort((a, b) => a[4] - b[4]);
await writeFile(new URL('../public/data/atlas-labels.json', import.meta.url), JSON.stringify(labels) + '\n');
