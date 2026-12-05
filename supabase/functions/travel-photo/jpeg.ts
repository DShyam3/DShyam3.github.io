/** Segments needed to decode baseline/progressive JPEG pixels; everything else is stripped or rejected. */
const ALLOWED_SEGMENTS = new Set([
  0xdb, // DQT: quantization tables
  0xc4, // DHT: Huffman tables
  0xc0, // SOF0: baseline DCT
  0xc1, // SOF1: extended sequential DCT
  0xc2, // SOF2: progressive DCT
  0xdd, // DRI: restart interval
  0xda, // SOS: start of scan
]);

/** Validate JPEG framing with a strict segment allowlist and strip APPn/COM metadata (including EXIF/GPS). */
export function cleanJpeg(input: Uint8Array): Uint8Array {
  if (input.length < 12 || input[0] !== 0xff || input[1] !== 0xd8) throw new Error('Invalid image');
  const chunks: Uint8Array[] = [input.subarray(0, 2)];
  let at = 2;
  let frame = false;
  let scan = false;
  let ended = false;
  while (at < input.length) {
    const start = at;
    if (input[at++] !== 0xff) throw new Error('Invalid marker');
    while (input[at] === 0xff) at++;
    const marker = input[at++];
    if (marker === 0xd9) {
      chunks.push(new Uint8Array([0xff, 0xd9]));
      ended = true;
      break; // Deliberately discard any trailing payload.
    }
    if (marker === undefined || marker === 0 || marker === 0xd8 || (marker >= 0xd0 && marker <= 0xd7)) throw new Error('Invalid marker');
    if (at + 2 > input.length) throw new Error('Truncated image');
    const length = input[at] * 256 + input[at + 1];
    const end = at + length;
    if (length < 2 || end > input.length) throw new Error('Invalid segment');
    const isMetadata = (marker >= 0xe0 && marker <= 0xef) || marker === 0xfe;
    if (!isMetadata && !ALLOWED_SEGMENTS.has(marker)) throw new Error('Unsupported segment');
    if ([0xc0, 0xc1, 0xc2].includes(marker)) {
      if (length < 8) throw new Error('Invalid frame');
      const height = input[at + 3] * 256 + input[at + 4];
      const width = input[at + 5] * 256 + input[at + 6];
      if (height < 1 || width < 1 || height > 2400 || width > 2400) throw new Error('Invalid dimensions');
      frame = true;
    }
    if (ALLOWED_SEGMENTS.has(marker)) chunks.push(input.subarray(start, end));
    at = end;
    if (marker === 0xda) {
      if (!frame) throw new Error('Missing frame');
      scan = true;
      const scanStart = at;
      while (at < input.length) {
        if (input[at] !== 0xff) { at++; continue; }
        let markerAt = at + 1;
        while (markerAt < input.length && input[markerAt] === 0xff) markerAt++;
        const next = input[markerAt];
        if ((markerAt === at + 1 && next === 0) || (next >= 0xd0 && next <= 0xd7)) { at = markerAt + 1; continue; }
        break;
      }
      chunks.push(input.subarray(scanStart, at));
    }
  }
  if (!frame || !scan || !ended) throw new Error('Incomplete image');
  const output = new Uint8Array(chunks.reduce((size, chunk) => size + chunk.length, 0));
  let offset = 0;
  for (const chunk of chunks) { output.set(chunk, offset); offset += chunk.length; }
  return output;
}
