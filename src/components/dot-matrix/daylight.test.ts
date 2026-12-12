import { expect, it } from 'vitest';
import { sunDirection } from './daylight';

it('lights Greenwich at equinox noon and the opposite hemisphere at midnight', () => {
    expect(sunDirection(Date.UTC(2026, 2, 20, 12)).uz).toBeGreaterThan(0.99);
    expect(sunDirection(Date.UTC(2026, 2, 20)).uz).toBeLessThan(-0.99);
    expect(sunDirection(Date.UTC(2026, 2, 20, 6)).ux).toBeGreaterThan(0.99);
});

it('tilts sunlight north in June and south in December, including leap years', () => {
    expect(sunDirection(Date.UTC(2028, 5, 21)).uy).toBeCloseTo(-0.398, 2);
    expect(sunDirection(Date.UTC(2028, 11, 21)).uy).toBeCloseTo(0.398, 2);
});
