import type { FileKind } from '@/lib/file-signature';

/**
 * Takes the camera details (place, date, device) out of a photo without touching
 * its pixels, so a published original is safe to keep. A HEIC's own smaller
 * pictures (thumbnail, depth) are part of how it is drawn, and stay.
 *
 * Each format keeps a named list of the parts needed to draw it and loses the
 * rest: a denylist would leak whatever a camera adds next. A file whose
 * structure cannot be followed is refused, never passed through.
 */

const REFUSED = 'The camera details could not be removed from this photo, so it was not uploaded.';
const refuse = (): never => { throw new Error(REFUSED); };

const text = (bytes: Uint8Array, at: number, length = 4): string => String.fromCharCode(...bytes.subarray(at, at + length));
const view = (bytes: Uint8Array): DataView => new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);

function join(parts: Uint8Array[]): Uint8Array<ArrayBuffer> {
  const out = new Uint8Array(parts.reduce((size, part) => size + part.length, 0));
  let at = 0;
  for (const part of parts) { out.set(part, at); at += part.length; }
  return out;
}

/** An EXIF block holding the orientation and nothing else: without it a phone's upright photo lies on its side. */
const orientationSegment = (orientation: number): Uint8Array => new Uint8Array([
  0xff, 0xe1, 0, 34, 0x45, 0x78, 0x69, 0x66, 0, 0, // APP1, length, "Exif"
  0x4d, 0x4d, 0, 42, 0, 0, 0, 8, 0, 1, // big-endian TIFF, one entry
  0x01, 0x12, 0, 3, 0, 0, 0, 1, 0, orientation, 0, 0, // Orientation, SHORT
  0, 0, 0, 0,
]);

function stripJpeg(bytes: Uint8Array, orientation?: number): Uint8Array<ArrayBuffer> {
  const parts = [bytes.subarray(0, 2)];
  if (orientation && orientation > 1 && orientation <= 8) parts.push(orientationSegment(orientation));
  let at = 2;
  let scanned = false;
  let ended = false;
  while (at < bytes.length) {
    // Stray bytes between parts are skipped, as a browser does, and so dropped.
    if (bytes[at] !== 0xff) { at++; continue; }
    const start = at++;
    while (bytes[at] === 0xff) at++;
    const marker = bytes[at++];
    // Anything after the end marker goes: phones hang a second picture there, with its own details.
    if (marker === 0xd9) { ended = true; break; }
    if (at + 2 > bytes.length) refuse();
    const end = at + bytes[at] * 256 + bytes[at + 1];
    if (end < at + 2 || end > bytes.length) refuse();
    const drawing = (marker >= 0xc0 && marker <= 0xcf && marker !== 0xc8) || (marker >= 0xda && marker <= 0xdd);
    const colour = (marker === 0xe2 && text(bytes, at + 2, 11) === 'ICC_PROFILE') || (marker === 0xee && text(bytes, at + 2, 5) === 'Adobe');
    const dropped = (marker >= 0xe0 && marker <= 0xef) || marker === 0xfe;
    if (!drawing && !dropped) refuse();
    at = end;
    if (marker === 0xda) {
      scanned = true;
      // Compressed data runs to the next marker that is neither a stuffed byte nor a restart.
      while (at < bytes.length) {
        if (bytes[at] !== 0xff) { at++; continue; }
        let next = at + 1;
        while (bytes[next] === 0xff) next++;
        if ((next === at + 1 && bytes[next] === 0) || (bytes[next] >= 0xd0 && bytes[next] <= 0xd7)) { at = next + 1; continue; }
        break;
      }
    }
    if (drawing || colour) parts.push(bytes.subarray(start, at));
  }
  // With no end marker, anything added to the file would pass as picture data.
  if (!scanned || !ended) refuse();
  parts.push(new Uint8Array([0xff, 0xd9]));
  return join(parts);
}

const PNG_KEPT = new Set(['IHDR', 'PLTE', 'IDAT', 'IEND', 'tRNS', 'cHRM', 'gAMA', 'iCCP', 'sBIT', 'sRGB', 'cICP', 'mDCV', 'cLLI', 'acTL', 'fcTL', 'fdAT']);

function stripPng(bytes: Uint8Array): Uint8Array<ArrayBuffer> {
  const data = view(bytes);
  const parts = [bytes.subarray(0, 8)];
  let at = 8;
  while (at + 12 <= bytes.length) {
    const end = at + 12 + data.getUint32(at);
    const type = text(bytes, at + 4);
    if (end > bytes.length) refuse();
    if (PNG_KEPT.has(type)) parts.push(bytes.subarray(at, end));
    if (type === 'IEND') return join(parts);
    at = end;
  }
  return refuse();
}

const WEBP_KEPT = new Set(['VP8 ', 'VP8L', 'VP8X', 'ALPH', 'ANIM', 'ANMF', 'ICCP']);

/** The chunks from `at` to `last` that draw the picture, each frame's own chunks included. */
function webpChunks(bytes: Uint8Array, from: number, last: number): Uint8Array[] {
  const data = view(bytes);
  const parts: Uint8Array[] = [];
  let at = from;
  while (at + 8 <= last) {
    const body = at + 8;
    const end = body + data.getUint32(at + 4, true);
    if (end > last) refuse();
    const type = text(bytes, at);
    if (type === 'ANMF') {
      const frame = join([bytes.subarray(at, body + 16), ...webpChunks(bytes, body + 16, end)]);
      view(frame).setUint32(4, frame.length - 8, true);
      parts.push(frame);
    } else if (WEBP_KEPT.has(type)) {
      const chunk = new Uint8Array(end - at + (end - at) % 2);
      chunk.set(bytes.subarray(at, end));
      if (type === 'VP8X') chunk[8] &= ~0x0c; // no longer has EXIF or XMP
      parts.push(chunk);
    }
    at = end + (end - at) % 2;
  }
  return parts;
}

function stripWebp(bytes: Uint8Array): Uint8Array<ArrayBuffer> {
  const data = view(bytes);
  const parts = webpChunks(bytes, 12, Math.min(bytes.length, 8 + data.getUint32(4, true)));
  if (!parts.length) refuse();
  const out = join([bytes.subarray(0, 12), ...parts]);
  view(out).setUint32(4, out.length - 8, true);
  return out;
}

function stripGif(bytes: Uint8Array): Uint8Array<ArrayBuffer> {
  const table = (flags: number) => (flags & 0x80 ? 3 * 2 ** ((flags & 7) + 1) : 0);
  const pastBlocks = (from: number) => {
    let at = from;
    while (at < bytes.length && bytes[at] !== 0) at += bytes[at] + 1;
    return at < bytes.length ? at + 1 : refuse();
  };
  let at = 13 + table(bytes[10]);
  const parts = [bytes.subarray(0, at)];
  while (at < bytes.length) {
    const start = at;
    if (bytes[at] === 0x3b) break;
    if (bytes[at] === 0x2c) {
      at = pastBlocks(at + 11 + table(bytes[at + 9]));
      parts.push(bytes.subarray(start, at));
    } else if (bytes[at] === 0x21) {
      const label = bytes[at + 1];
      at = pastBlocks(at + 2);
      // Frame timing and the loop count; comments and XMP go.
      const loop = label === 0xff && ['NETSCAPE2.0', 'ANIMEXTS1.0'].includes(text(bytes, start + 3, 11));
      if (label === 0xf9 || loop) parts.push(bytes.subarray(start, at));
    } else refuse();
  }
  if (parts.length < 2) refuse();
  parts.push(new Uint8Array([0x3b]));
  return join(parts);
}

interface Box { type: string; start: number; body: number; end: number }

function boxes(bytes: Uint8Array, from: number, to: number): Box[] {
  const data = view(bytes);
  const found: Box[] = [];
  let at = from;
  while (at < to) {
    if (at + 8 > to) refuse();
    let size = data.getUint32(at);
    let body = at + 8;
    if (size === 1) {
      if (at + 16 > to) refuse();
      size = Number(data.getBigUint64(at + 8));
      body += 8;
    } else if (size === 0) size = to - at;
    if (at + size < body || at + size > to) refuse();
    found.push({ type: text(bytes, at + 4), start: at, body, end: at + size });
    at += size;
  }
  return found;
}

const HEIC_META = new Set(['hdlr', 'pitm', 'iinf', 'iloc', 'iref', 'iprp', 'idat', 'dinf', 'grpl']);
/** The kinds of item that are picture data; EXIF, XMP and anything unnamed are not, nor a whole JPEG, which has details of its own. */
const HEIC_PICTURES = new Set(['hvc1', 'grid', 'iovl', 'iden', 'tmap', 'av01']);
/** Properties that are words or dates. The rest say how to draw, and are found by position, so none is removed. */
const HEIC_WORDS = new Set(['udes', 'crtt', 'mdft', 'uuid']);

/** EXIF with nothing in it. Zeroes alone make a strict reader refuse the whole picture. */
const EMPTY_EXIF = [0, 0, 0, 0, 0x4d, 0x4d, 0, 42, 0, 0, 0, 8, 0, 0, 0, 0, 0, 0];

/**
 * A HEIC finds its parts by byte offset, so nothing moves: every byte that no
 * picture item points at is zeroed where it lies.
 */
function stripHeic(bytes: Uint8Array): Uint8Array<ArrayBuffer> {
  const out = new Uint8Array(bytes);
  const data = view(bytes);
  const blank = (box: Box) => {
    out.fill(0, box.body, box.end);
    out.set([0x66, 0x72, 0x65, 0x65], box.start + 4); // "free"
  };
  const top = boxes(bytes, 0, bytes.length);
  const meta = top.find(box => box.type === 'meta') ?? refuse();
  for (const box of top) if (box !== meta && box.type !== 'ftyp' && box.type !== 'mdat') blank(box);

  const inside = boxes(bytes, meta.body + 4, meta.end);
  for (const box of inside) {
    if (!HEIC_META.has(box.type)) blank(box);
    if (box.type === 'hdlr') out.fill(0, box.body + 24, box.end); // a free-text name
    if (box.type !== 'iprp') continue;
    for (const list of boxes(bytes, box.body, box.end).filter(child => child.type === 'ipco')) {
      for (const property of boxes(bytes, list.body, list.end)) if (HEIC_WORDS.has(property.type)) blank(property);
    }
  }
  const iinf = inside.find(box => box.type === 'iinf') ?? refuse();
  const iloc = inside.find(box => box.type === 'iloc') ?? refuse();
  const idat = inside.find(box => box.type === 'idat');

  const pictures = new Set<number>();
  const exif = new Set<number>();
  const derived = new Set<number>(); // drawn from another item, with no data of its own
  for (const entry of boxes(bytes, iinf.body + (bytes[iinf.body] === 0 ? 6 : 8), iinf.end)) {
    const version = bytes[entry.body];
    if (entry.type !== 'infe' || version < 2) refuse();
    const wide = version > 2;
    const id = wide ? data.getUint32(entry.body + 4) : data.getUint16(entry.body + 4);
    const typeAt = entry.body + (wide ? 10 : 8);
    const type = text(bytes, typeAt);
    out.fill(0, typeAt + 4, entry.end); // its free-text name
    if (HEIC_PICTURES.has(type)) pictures.add(id);
    if (type === 'Exif') exif.add(id);
    if (type === 'iden') derived.add(id);
  }
  if (!pictures.size) refuse();

  // Zero every data area, then copy back only what a picture item points at.
  const areas = [...top.filter(box => box.type === 'mdat'), ...(idat ? [idat] : [])];
  for (const area of areas) out.fill(0, area.body, area.end);

  let at = iloc.body + 4;
  const read = (size: number): number => {
    if (at + size > iloc.end) refuse();
    let value = 0;
    for (let i = 0; i < size; i++) value = value * 256 + bytes[at++];
    return value;
  };
  const version = bytes[iloc.body];
  const sizes = read(2);
  const [offsetSize, lengthSize, baseSize, indexSize] = [sizes >> 12, (sizes >> 8) & 15, (sizes >> 4) & 15, version ? sizes & 15 : 0];
  for (let items = read(version < 2 ? 2 : 4); items > 0; items--) {
    const id = read(version < 2 ? 2 : 4);
    const method = version ? read(2) & 15 : 0;
    const elsewhere = read(2);
    const base = read(baseSize);
    for (let extents = read(2); extents > 0; extents--) {
      read(indexSize);
      const offset = base + read(offsetSize);
      const length = read(lengthSize);
      const start = method === 1 && idat ? idat.body + offset : offset;
      const stored = areas.some(area => start >= area.body && start + length <= area.end);
      if (exif.has(id) && stored && length >= EMPTY_EXIF.length) out.set(EMPTY_EXIF, start);
      if (!pictures.has(id) || (!length && derived.has(id))) continue;
      // Length 0 means "to the end of the file", which would keep everything.
      if (elsewhere || method > 1 || !length || (method === 1 && !idat) || !stored) refuse();
      out.set(bytes.subarray(start, start + length), start);
    }
  }
  return out;
}

/** Whether a WebP or PNG moves, from its first bytes: a copy drawn from it would hold still. */
export const isAnimated = (start: Uint8Array, kind: FileKind): boolean =>
  (kind === 'webp' && text(start, 12) === 'VP8X' && (start[20] & 2) !== 0) ||
  (kind === 'png' && new TextDecoder('latin1').decode(start).includes('acTL'));

/** `orientation` is the EXIF value, 1 to 8. Only a JPEG needs it back: a HEIC keeps its own, and phones write no other format turned. */
export function stripMetadata(bytes: Uint8Array, kind: FileKind, orientation?: number): Uint8Array<ArrayBuffer> {
  try {
    switch (kind) {
      case 'jpeg': return stripJpeg(bytes, orientation);
      case 'png': return stripPng(bytes);
      case 'webp': return stripWebp(bytes);
      case 'gif': return stripGif(bytes);
      case 'heic': return stripHeic(bytes);
      default: return refuse();
    }
  } catch {
    // Including a read past the end of a cut-off file.
    return refuse();
  }
}
