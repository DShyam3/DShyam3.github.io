export interface ZipEntry { name: string; bytes: Uint8Array<ArrayBuffer> }

const CRC = Uint32Array.from({ length: 256 }, (_, n) => {
  for (let k = 0; k < 8; k++) n = n & 1 ? 0xedb88320 ^ (n >>> 1) : n >>> 1;
  return n;
});
const crc32 = (bytes: Uint8Array) => {
  let crc = 0xffffffff;
  for (const byte of bytes) crc = CRC[(crc ^ byte) & 0xff] ^ (crc >>> 8);
  return (crc ^ 0xffffffff) >>> 0;
};

const deflated = async (bytes: Uint8Array<ArrayBuffer>) =>
  new Uint8Array(await new Response(new Blob([bytes]).stream().pipeThrough(new CompressionStream('deflate-raw'))).arrayBuffer());

/** A plain .zip, which every phone and computer opens. Text is compressed; pictures and PDFs already are. */
export async function makeZip(entries: ZipEntry[], when = new Date()): Promise<Blob> {
  // The older, universal form of the format counts files in 16 bits and bytes in 32.
  if (entries.length > 0xffff) throw new Error('Too many files for one zip');
  const time = (when.getHours() << 11) | (when.getMinutes() << 5) | (when.getSeconds() >> 1);
  const date = ((when.getFullYear() - 1980) << 9) | ((when.getMonth() + 1) << 5) | when.getDate();
  const parts: BlobPart[] = [];
  const index: BlobPart[] = [];
  let offset = 0;
  let indexSize = 0;

  for (const { name, bytes } of entries) {
    const path = new TextEncoder().encode(name);
    const packed = /\.(json|txt)$/.test(name) && typeof CompressionStream === 'function' ? await deflated(bytes) : null;
    const body = packed ?? bytes;
    // From "version needed" to "extra length": the same 26 bytes stand in both of a file's headers.
    const shared = new DataView(new ArrayBuffer(26));
    shared.setUint16(0, 20, true);
    shared.setUint16(2, 0x0800, true); // The name is UTF-8.
    shared.setUint16(4, packed ? 8 : 0, true);
    shared.setUint16(6, time, true);
    shared.setUint16(8, date, true);
    shared.setUint32(10, crc32(bytes), true);
    shared.setUint32(14, body.length, true);
    shared.setUint32(18, bytes.length, true);
    shared.setUint16(22, path.length, true);

    parts.push(new Uint8Array([0x50, 0x4b, 3, 4]), shared.buffer, path, body);
    const place = new DataView(new ArrayBuffer(14));
    place.setUint32(10, offset, true);
    index.push(new Uint8Array([0x50, 0x4b, 1, 2, 20, 0]), shared.buffer, place.buffer, path);
    offset += 30 + path.length + body.length;
    indexSize += 46 + path.length;
    if (offset + indexSize > 0xffffffff) throw new Error('Too much for one zip');
  }

  const end = new DataView(new ArrayBuffer(22));
  end.setUint32(0, 0x06054b50, true);
  end.setUint16(8, entries.length, true);
  end.setUint16(10, entries.length, true);
  end.setUint32(12, indexSize, true);
  end.setUint32(16, offset, true);
  return new Blob([...parts, ...index, end.buffer], { type: 'application/zip' });
}
