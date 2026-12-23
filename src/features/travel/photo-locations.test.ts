import { expect, it, vi } from 'vitest';
import { photoPoint, readPhotoLocations } from './photo-locations';

it('keeps only valid photo coordinates, including the equator and date line', () => {
  expect(photoPoint({ latitude: 0, longitude: -180 })).toEqual({ lat: 0, lon: -180 });
  expect(photoPoint({ latitude: 90, longitude: 0 })).toEqual({ lat: 90, lon: 0 });
  for (const value of [undefined, null, '', '0', 181, -181, Infinity, NaN]) {
    expect(photoPoint({ latitude: 0, longitude: value })).toBeNull();
  }
  expect(photoPoint({ latitude: -91, longitude: 0 })).toBeNull();
  expect(photoPoint(undefined)).toBeNull();
});

vi.mock('exifr', () => ({ default: { gps: vi.fn() } }));

it('skips disguised files, unreadable metadata and files without coordinates', async () => {
  const { default: { gps } } = await import('exifr');
  const jpeg = new File([new Uint8Array([255, 216, 255])], 'real.jpg');
  const fake = new File(['invalid'], 'fake.jpg', { type: 'image/jpeg' });
  vi.mocked(gps).mockRejectedValueOnce(new Error()).mockResolvedValueOnce({ latitude: NaN, longitude: NaN })
    .mockResolvedValueOnce({ latitude: 12, longitude: 34 });
  const controller = new AbortController();
  expect(await readPhotoLocations([fake, jpeg, jpeg, jpeg], controller.signal, vi.fn())).toEqual([{ lat: 12, lon: 34 }]);
  controller.abort();
  expect(await readPhotoLocations([jpeg], controller.signal, vi.fn())).toEqual([]);
  expect(gps).toHaveBeenCalledTimes(3);
});

it('decodes real EXIF coordinates with the installed reader', async () => {
  // Synthetic JPEG header with just the GPS IFD for 51°30′ N, 0°06′ W.
  const header = '/9j/4QCIRXhpZgAASUkqAAgAAAABACWIBAABAAAAGgAAAAAAAAAEAAEAAgACAAAATgAAAAIABQADAAAAUAAAAAMAAgACAAAAVwAAAAQABQADAAAAaAAAAAAAAAAzAAAAAQAAAB4AAAABAAAAAAAAAAEAAAAAAAAAAQAAAAYAAAABAAAAAAAAAAEAAAD/2Q==';
  const { default: reader } = await vi.importActual<typeof import('exifr')>('exifr');
  const bytes = Uint8Array.from(atob(header), char => char.charCodeAt(0));
  expect(photoPoint(await reader.gps(bytes))).toEqual({ lat: 51.5, lon: -0.1 });
});
