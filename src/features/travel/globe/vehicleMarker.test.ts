import { describe, expect, it } from 'vitest';
import { vehicleMarker } from './vehicleMarker';

describe('journey markers', () => {
  it.each([
    ['A388', 'Airbus A380', 1.12],
    ['B744', 'Boeing 747-400', 1.12],
    ['A359', 'Airbus A350-900', 1.04],
    ['77W', 'Boeing 777-300ER', 1.04],
    ['789', 'Boeing 787-9', 1.04],
    ['DH8D', 'Dash 8', 0.94],
    ['AT76', 'ATR 72-600', 0.94],
    ['B738', 'Boeing 737-800', 0.94],
  ] as const)('maps %s to its named aircraft family', (code, name, scale) => {
    const marker = vehicleMarker('flight', code);
    expect(marker).toEqual(vehicleMarker('flight', name));
    expect(marker.scale).toBe(scale);
  });

  it('uses a narrow-body jet for missing or unknown aircraft', () => {
    const fallback = vehicleMarker('flight', 'A320');
    expect(vehicleMarker('flight', null)).toEqual(fallback);
    expect(vehicleMarker('flight', 'unknown')).toEqual(fallback);
  });

  it('keeps vessel, rail, road and each aircraft silhouette distinct', () => {
    const aircraft = ['A388', 'A359', 'A320', 'AT76'].map(code => vehicleMarker('flight', code).path);
    const other = (['ferry', 'train', 'drive'] as const).map(mode => vehicleMarker(mode, 'A388').path);
    expect(new Set([...aircraft, ...other]).size).toBe(7);
    expect(vehicleMarker('bus')).toEqual(vehicleMarker('drive'));
  });
});
