import { expect, it } from 'vitest';
import { isAnimated, stripMetadata } from './strip-metadata';

// Invented files: just enough structure for each format, with SECRET wherever a camera writes details.
const SECRET = 'SECRET-PLACE';
const ascii = (text: string) => [...text].map(char => char.charCodeAt(0));
const u16 = (n: number) => [n >> 8, n & 255];
const u32 = (n: number) => [...u16(n >>> 16), ...u16(n & 65535)];
const le32 = (n: number) => u32(n).reverse();
const bytes = (...parts: number[][]) => new Uint8Array(parts.flat());
const asText = (file: Uint8Array) => String.fromCharCode(...file);

const segment = (marker: number, body: number[]) => [0xff, marker, ...u16(body.length + 2), ...body];
const frame = segment(0xc0, [8, 0, 1, 0, 1, 1, 1, 0x11, 0]);
const scan = [...segment(0xda, [1, 1, 0, 0, 63, 0]), 1, 0xff, 0, 2, 0xff, 0xd0, 3];
const icc = segment(0xe2, ascii('ICC_PROFILE\0colour'));

it('strips a JPEG, its colour kept and its pixels unchanged', () => {
  const second = [0xff, 0xd8, ...segment(0xe1, ascii(SECRET)), 0xff, 0xd9];
  const file = bytes([0xff, 0xd8], segment(0xe1, ascii('Exif\0\0' + SECRET)), icc, segment(0xe2, ascii('MPF\0' + SECRET)),
    segment(0xed, ascii(SECRET)), segment(0xfe, ascii(SECRET)), frame, scan, [0xff, 0xd9], second);
  expect(stripMetadata(file, 'jpeg', 1)).toEqual(bytes([0xff, 0xd8], icc, frame, scan, [0xff, 0xd9]));
});

it('skips stray bytes between the parts of a JPEG', () => {
  expect(stripMetadata(bytes([0xff, 0xd8], [0, 0], frame, scan, [0xff, 0xd9]), 'jpeg')).toEqual(bytes([0xff, 0xd8], frame, scan, [0xff, 0xd9]));
});

it('keeps a turned JPEG upright', async () => {
  const { default: { orientation, parse } } = await import('exifr');
  const out = stripMetadata(bytes([0xff, 0xd8], frame, scan, [0xff, 0xd9]), 'jpeg', 6);
  expect(await orientation(out)).toBe(6);
  expect(Object.keys(await parse(out))).toEqual(['Orientation']);
});

it('strips a PNG', () => {
  const chunk = (type: string, body: number[] = []) => [...u32(body.length), ...ascii(type), ...body, 0, 0, 0, 0];
  const head = [0x89, ...ascii('PNG\r\n\x1a\n')];
  const file = bytes(head, chunk('IHDR', [1]), chunk('eXIf', ascii(SECRET)), chunk('iTXt', ascii(SECRET)), chunk('tRNS', [2]), chunk('IDAT', [3]), chunk('IEND'), ascii(SECRET));
  expect(stripMetadata(file, 'png')).toEqual(bytes(head, chunk('IHDR', [1]), chunk('tRNS', [2]), chunk('IDAT', [3]), chunk('IEND')));
});

it('strips a WebP and says so in its header', () => {
  const chunk = (type: string, body: number[]) => [...ascii(type), ...le32(body.length), ...body, ...(body.length % 2 ? [0] : [])];
  const riff = (...chunks: number[][]) => bytes(ascii('RIFF'), le32(chunks.flat().length + 4), ascii('WEBP'), ...chunks);
  const size = [0, 0, 0, 1, 0, 0, 1, 0, 0];
  const file = riff(chunk('VP8X', [0x1c, ...size]), chunk('VP8 ', [1, 2, 3]), chunk('EXIF', ascii(SECRET)), chunk('XMP ', ascii(SECRET)));
  expect(stripMetadata(file, 'webp')).toEqual(riff(chunk('VP8X', [0x10, ...size]), chunk('VP8 ', [1, 2, 3])));
});

it('strips inside the frames of a moving WebP', () => {
  const chunk = (type: string, body: number[]) => [...ascii(type), ...le32(body.length), ...body];
  const riff = (...chunks: number[][]) => bytes(ascii('RIFF'), le32(chunks.flat().length + 4), ascii('WEBP'), ...chunks);
  const head = chunk('VP8X', [2, ...Array<number>(9).fill(0)]), place = Array<number>(16).fill(7), picture = chunk('VP8 ', [1, 2]);
  const out = stripMetadata(riff(head, chunk('ANMF', [...place, ...picture, ...chunk('EXIF', ascii(SECRET))])), 'webp');
  expect(out).toEqual(riff(head, chunk('ANMF', [...place, ...picture])));
  expect(isAnimated(out, 'webp')).toBe(true);
});

it('strips a GIF and keeps its loop', () => {
  const head = [...ascii('GIF89a'), 1, 0, 1, 0, 0x80, 0, 0, 1, 2, 3, 4, 5, 6];
  const loop = [0x21, 0xff, 11, ...ascii('NETSCAPE2.0'), 3, 1, 0, 0, 0];
  const image = [0x2c, 0, 0, 0, 0, 1, 0, 1, 0, 0, 2, 2, 0x44, 1, 0];
  const comment = [0x21, 0xfe, SECRET.length, ...ascii(SECRET), 0];
  expect(stripMetadata(bytes(head, comment, loop, image, [0x3b]), 'gif')).toEqual(bytes(head, loop, image, [0x3b]));
});

function heic() {
  const box = (type: string, ...body: number[][]) => { const flat = body.flat(); return [...u32(flat.length + 8), ...ascii(type), ...flat]; };
  const item = (id: number, type: string) => box('infe', [2, 0, 0, 0], u16(id), u16(0), ascii(type), ascii(SECRET), [0]);
  const picture = ascii('PIXELS'), secret = ascii(SECRET);
  const build = (data: number) => {
    const at = (id: number, offset: number, length: number) => [...u16(id), ...u16(0), ...u16(1), ...u32(offset), ...u32(length)];
    return [box('ftyp', ascii('heic'), u32(0)), box('meta', u32(0),
      box('iinf', u32(0), u16(4), item(1, 'hvc1'), item(2, 'Exif'), item(3, 'jpeg'), item(4, 'iden')),
      box('iloc', u32(0), [0x44, 0], u16(4), at(1, data, picture.length), at(2, data + picture.length, secret.length), at(3, data + picture.length + secret.length, secret.length), at(4, 0, 0)),
      box('hdlr', Array<number>(24).fill(0), secret), box('uuid', secret))].flat();
  };
  const data = build(0).length + 8;
  // The last run of bytes belongs to no item at all.
  return { file: bytes(build(data), box('mdat', picture, secret, secret, secret), box('moov', secret)), data };
}

it('blanks a HEIC in place, so its offsets still hold', () => {
  const { file, data } = heic();
  const out = stripMetadata(file, 'heic');
  expect(out).toHaveLength(file.length);
  expect(asText(out)).not.toContain(SECRET);
  expect(asText(out.subarray(data, data + 6))).toBe('PIXELS');
});

it('refuses a file it cannot follow', () => {
  const { file } = heic();
  for (const [broken, kind] of [
    [file.subarray(0, 60), 'heic'], [bytes([0xff, 0xd8, 0xff, 0xe1, 0xff, 0xff, 1]), 'jpeg'],
    [bytes([0xff, 0xd8, 0xff, 0xd9]), 'jpeg'], [bytes([0xff, 0xd8], frame, scan, ascii(SECRET)), 'jpeg'], [bytes(ascii('GIF89a')), 'gif'], [new Uint8Array(20), 'png'], [new Uint8Array(20), 'webp'],
  ] as const) expect(() => stripMetadata(broken, kind)).toThrow('not uploaded');
});
