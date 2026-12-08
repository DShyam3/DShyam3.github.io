import { describe, expect, it } from 'vitest';
import { parseAirportCoords } from './travel-routes';
import { parseWorldPorts, searchLocalAirports, searchLocalPorts } from './world-hubs';

describe('world-hubs', () => {
  it('parses packed world ports and ignores malformed lines', () => {
    const ports = parseWorldPorts([
      'Dover|51.1234|1.3210|5',
      'bad-line',
      'Southampton|50.8967|-1.4043|4',
    ].join('\n'));
    expect(ports).toHaveLength(2);
    expect(ports[0]).toMatchObject({ name: 'Dover', lat: 51.1234, lon: 1.321, rank: 5 });
    expect(ports[1]).toMatchObject({ name: 'Southampton', lat: 50.8967, lon: -1.4043, rank: 4 });
  });

  it('ranks exact IATA matches before prefix and city matches', () => {
    const airports = parseAirportCoords([
      'LHR|51.4707|-0.4599|GB|London',
      'LTN|51.8747|-0.3683|GB|Luton',
      'LGW|51.1487|-0.1857|GB|London',
    ].join('\n'));
    const byCode = searchLocalAirports('ltn', airports);
    expect(byCode[0]?.value).toBe('LTN');

    const byCity = searchLocalAirports('London', airports);
    expect(byCity.map(r => r.value)).toEqual(['LGW', 'LHR']);
  });

  it('ranks higher-priority matching ports first', () => {
    const ports = parseWorldPorts([
      'Port of Dover|51.12|1.32|7',
      'Dover|51.1234|1.3210|4',
    ].join('\n'));
    const results = searchLocalPorts('dover', ports);
    expect(results[0]?.value).toBe('Dover');
  });
});
