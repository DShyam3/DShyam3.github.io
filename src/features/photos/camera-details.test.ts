import { expect, it, vi } from 'vitest';
import { cameraDetails, lensLabel, PICK, readableHeic, settingsLine } from './camera-details';

vi.mock('@/integrations/supabase/client', () => ({ supabase: {} }));

it('keeps the camera and its clock time', () => {
  expect(cameraDetails({ Make: 'Acme', Model: 'One\0', DateTimeOriginal: '2020:02:03 04:05:06' }))
    .toMatchObject({ camera: 'Acme One', taken_at: '2020-02-03T04:05:06' });
  expect(cameraDetails({ Make: 'Acme', Model: 'ACME Two' }).camera).toBe('ACME Two');
});

it('keeps nothing from a missing or unset tag', () => {
  const none = { camera: null, lens: null, aperture: null, shutter_seconds: null, iso: null, taken_at: null };
  expect(cameraDetails(undefined)).toEqual(none);
  expect(cameraDetails({ Make: 7, DateTimeOriginal: '0000:00:00 00:00:00' })).toEqual(none);
});

it('drops settings no camera has', () => {
  for (const bad of [0, -1, NaN, Infinity, 1e12, '1.8']) {
    expect(cameraDetails({ FNumber: bad, ExposureTime: bad, ISO: bad })).toMatchObject({ aperture: null, shutter_seconds: null, iso: null });
  }
  expect(cameraDetails({ Model: 'x'.repeat(201), LensModel: 'x'.repeat(201), ISO: [100, 0] })).toMatchObject({ camera: null, lens: null, iso: 100 });
});

it('reads the lens and settings under the names exifr gives them', async () => {
  const text = (words: string) => [...words].map(char => char.charCodeAt(0));
  const u16 = (n: number) => [n >> 8, n & 255], u32 = (n: number) => [...u16(n >>> 16), ...u16(n & 65535)];
  const entry = (tag: number, type: number, count: number, value: number[]) => [...u16(tag), ...u16(type), ...u32(count), ...value];
  const lens = [...text('Acme One back camera 6.7mm f/1.8'), 0];
  // IFD0 at 8 points to the Exif block at 26; its long values follow its four entries, at 80.
  const tiff = [...text('MM'), 0, 42, ...u32(8),
    ...u16(1), ...entry(0x8769, 4, 1, u32(26)), ...u32(0),
    ...u16(4),
    ...entry(0x829a, 5, 1, u32(80)), ...entry(0x829d, 5, 1, u32(88)),
    ...entry(0x8827, 3, 1, [...u16(100), 0, 0]), ...entry(0xa434, 2, lens.length, u32(96)),
    ...u32(0), ...u32(1), ...u32(250), ...u32(18), ...u32(10), ...lens];
  const app1 = [...text('Exif'), 0, 0, ...tiff];
  const jpeg = new Uint8Array([0xff, 0xd8, 0xff, 0xe1, ...u16(app1.length + 2), ...app1, 0xff, 0xd9]);
  const { default: { parse } } = await import('exifr');
  expect(cameraDetails(await parse(jpeg, { pick: PICK, reviveValues: false })))
    .toMatchObject({ lens: 'Acme One back camera 6.7mm f/1.8', aperture: 1.8, shutter_seconds: 0.004, iso: 100 });
});

it('writes the settings, leaving out what is missing', () => {
  expect(settingsLine({ aperture: 1.78, shutter_seconds: 0.004, iso: 100 })).toBe('f/1.8 · 1/250 s · ISO 100');
  expect([2, 0.5, 1 / 3].map(shutter_seconds => settingsLine({ shutter_seconds }))).toEqual(['2 s', '0.5 s', '1/3 s']);
  expect(settingsLine({ aperture: null, iso: null })).toBe('');
});

it('does not repeat the camera in the lens', () => {
  expect(lensLabel('Acme One back camera 6.7mm f/1.8', 'Acme One')).toBe('back camera 6.7mm f/1.8');
  expect(lensLabel('One Pro back camera', 'Acme One Pro')).toBe('back camera');
  expect(lensLabel('Acme 35mm f/2', 'Other Two')).toBe('Acme 35mm f/2');
  expect(lensLabel('Acme One', 'Acme One')).toBe('');
});

it('reads a HEIC that lists many formats, without moving its parts', async () => {
  const text = (words: string) => [...words].map(char => char.charCodeAt(0));
  const u16 = (n: number) => [n >> 8, n & 255], u32 = (n: number) => [...u16(n >>> 16), ...u16(n & 65535)];
  const box = (type: string, ...body: number[][]) => [...u32(body.flat().length + 8), ...text(type), ...body.flat()];
  // EXIF holding one tag: Make = "Ace".
  const exif = [...u32(0), ...text('MM'), 0, 42, ...u32(8), ...u16(1), ...u16(271), ...u16(2), ...u32(4), ...text('Ace'), 0, ...u32(0)];
  const build = (at: number) => [
    ...box('ftyp', text('heic'), u32(0), text('mif1MiHEMiPrmiafMiHBheictmapMiHAheix')),
    ...box('meta', u32(0), box('hdlr', u32(0), u32(0), text('pict'), Array<number>(13).fill(0)),
      box('iinf', u32(0), u16(1), box('infe', [2, 0, 0, 0], u16(1), u16(0), text('Exif'), [0])),
      box('iloc', u32(0), [0x44, 0], u16(1), u16(1), u16(0), u16(1), u32(at), u32(exif.length))),
  ];
  const file = new Uint8Array([...build(build(0).length + 8), ...box('mdat', exif)]);
  const { default: { parse } } = await import('exifr');
  await expect(parse(file)).rejects.toThrow('Unknown file format');
  expect(await parse(readableHeic(file), ['Make'])).toEqual({ Make: 'Ace' });
});
