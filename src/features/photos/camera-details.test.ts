import { expect, it, vi } from 'vitest';
import { cameraDetails, readableHeic } from './camera-details';

vi.mock('@/integrations/supabase/client', () => ({ supabase: {} }));

it('keeps the camera and its clock time', () => {
  expect(cameraDetails({ Make: 'Acme', Model: 'One\0', DateTimeOriginal: '2020:02:03 04:05:06' }))
    .toEqual({ camera: 'Acme One', taken_at: '2020-02-03T04:05:06' });
  expect(cameraDetails({ Make: 'Acme', Model: 'ACME Two' }).camera).toBe('ACME Two');
});

it('keeps nothing from a missing or unset tag', () => {
  const none = { camera: null, taken_at: null };
  expect(cameraDetails(undefined)).toEqual(none);
  expect(cameraDetails({ Make: 7, DateTimeOriginal: '0000:00:00 00:00:00' })).toEqual(none);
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
