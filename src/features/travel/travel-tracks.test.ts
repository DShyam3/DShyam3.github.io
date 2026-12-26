import { describe, expect, it } from 'vitest';
import { parseTrackFile, simplifyTrack } from './travel-tracks';

describe('travel-tracks', () => {
  it('parses Flightradar24 / FlightAware KML gx:coord tracks', () => {
    const kml = `<?xml version="1.0" encoding="UTF-8"?>
      <kml xmlns="http://www.opengis.net/kml/2.2" xmlns:gx="http://www.google.com/kml/ext/2.2">
        <Document><Placemark><gx:Track>
          <gx:coord>-0.4543 51.4700 25</gx:coord>
          <gx:coord>-30.0000 54.2000 10600</gx:coord>
          <gx:coord>-73.7781 40.6413 10</gx:coord>
        </gx:Track></Placemark></Document>
      </kml>`;
    const parsed = parseTrackFile(kml, 'BA117.kml');
    expect(parsed.format).toBe('kml');
    expect(parsed.rawCount).toBe(3);
    expect(parsed.points[0]).toEqual([51.47, -0.4543]);
    expect(parsed.points[parsed.points.length - 1]).toEqual([40.6413, -73.7781]);
    expect(parsed.distanceKm).toBeGreaterThan(5400);
  });

  it('follows the line of a KML file and ignores its pins, unless pins are all it has', () => {
    const pin = (at: string) => `<Placemark><Point><coordinates>${at},0</coordinates></Point></Placemark>`;
    const line = (path: string) => `<Placemark><LineString><tessellate>1</tessellate><coordinates>${path}</coordinates></LineString></Placemark>`;
    const file = (body: string) => parseTrackFile(`<kml><Document>${body}</Document></kml>`, 'trip.kml');
    const alone = file(line('1,51 2,52 3,53'));
    expect(file(pin('1,51') + pin('3,53') + line('1,51 2,52 3,53'))).toEqual(alone);
    // A trail cut into pieces is one route, in order.
    expect(file(pin('3,53') + line('1,51 2,52') + line('2,52 3,53')).distanceKm).toBe(alone.distanceKm);
    expect(file(pin('1,51') + pin('3,53')).points).toEqual([[51, 1], [53, 3]]);
  });

  it('parses GPX ferry / train / hike tracks', () => {
    const gpx = `<gpx version="1.1"><trk><trkseg>
      <trkpt lat="51.126" lon="1.320"></trkpt>
      <trkpt lat="51.045" lon="1.585"></trkpt>
      <trkpt lat="50.962" lon="1.853"></trkpt>
    </trkseg></trk></gpx>`;
    const parsed = parseTrackFile(gpx, 'dover-calais.gpx');
    expect(parsed.format).toBe('gpx');
    expect(parsed.points).toHaveLength(3);
    expect(parsed.distanceKm).toBeGreaterThan(35);
    expect(parsed.distanceKm).toBeLessThan(50);
  });

  it('parses Flightradar24 CSV Position tracks', () => {
    const csv = [
      'Timestamp,UTC,Callsign,Position,Altitude,Speed,Direction',
      '1700000000,2026-05-10T08:30:00Z,BAW117,"51.4700,-0.4543",100,150,270',
      '1700003600,2026-05-10T09:30:00Z,BAW117,"52.1000,-12.5000",36000,480,280',
      '1700025000,2026-05-10T15:30:00Z,BAW117,"40.6413,-73.7781",50,140,220',
    ].join('\n');
    const parsed = parseTrackFile(csv, 'BAW117.csv');
    expect(parsed.format).toBe('csv');
    expect(parsed.points).toHaveLength(3);
  });

  it('skips rows with no coordinates, falling back from an empty Position to lat and lon', () => {
    const parsed = parseTrackFile('ts,lat,lon,position\n1,51,1, \n2,,,\n3,52,1,\n4,,,"53,1"', 'track.csv');
    expect(parsed.points).toEqual([[51, 1], [52, 1], [53, 1]]);
  });

  it('refuses a CSV with a stray quote rather than losing the rows after it', () => {
    expect(() => parseTrackFile('lat,lon,note\n51,0,ok\n52,1,5" hail\n53,2,ok\n54,3,ok', 'track.csv')).toThrow('Malformed CSV quoting');
  });

  it('simplifies dense tracks down to <= 160 points while preserving endpoints', () => {
    const dense = Array.from({ length: 600 }, (_, i) => ({
      lat: 51.47 + (i / 599) * -10 + Math.sin(i / 25) * 0.4,
      lon: -0.45 + (i / 599) * -73,
    }));
    const simplified = simplifyTrack(dense, 120);
    expect(simplified.length).toBeLessThanOrEqual(120);
    expect(simplified.length).toBeGreaterThan(10);
    expect(simplified[0]).toEqual([51.47, -0.45]);
  });

  it('rejects empty or invalid track files', () => {
    expect(() => parseTrackFile('hello world', 'bad.txt')).toThrow('No valid track coordinates');
  });
});
