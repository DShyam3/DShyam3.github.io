import { expect, it, vi } from 'vitest';
import { photoDisplayUrl, photoPreviewUrl, uploadPhoto } from './storage';

const upload = vi.hoisted(() => vi.fn());
vi.mock('@/integrations/supabase/client', () => ({
  supabase: { storage: { from: () => ({
    upload,
    getPublicUrl: (path: string) => ({ data: { publicUrl: 'https://example.org/photos/' + path } }),
  }) } },
}));
vi.mock('@/lib/images/raster', () => ({
  cleanImage: async (file: Blob) => {
    if (file.type === 'image/heic') throw new Error('No decoder');
    return { blob: new Blob(['preview'], { type: 'image/webp' }), ext: 'webp' };
  },
  displayCopy: async (_file: Blob, opaque: boolean) => new Blob(['display'], { type: opaque ? 'image/jpeg' : 'image/webp' }),
}));
vi.mock('@/lib/images/strip-metadata', () => ({ isAnimated: () => false, stripMetadata: () => new TextEncoder().encode('stripped') }));

it('uploads only a display copy for a cover and preserves old paths', async () => {
  upload.mockResolvedValue({ error: null });
  const url = await uploadPhoto(new File([new Uint8Array([255, 216, 255, 217])], 'photo.jpg'));
  expect(upload).toHaveBeenCalledOnce();
  expect(upload.mock.calls[0][1].type).toBe('image/webp');
  expect(photoPreviewUrl(url)).toBe(url);
});

it('stores a gallery photo as a display copy, a preview and a stripped original', async () => {
  upload.mockReset().mockResolvedValue({ error: null });
  const url = await uploadPhoto(new File([new Uint8Array([255, 216, 255, 217])], 'photo.jpg'), true);
  const stored = upload.mock.calls.map(([path]) => 'https://example.org/photos/' + path);
  expect(stored).toEqual([photoDisplayUrl(url), photoPreviewUrl(url), url]);
  expect(stored[0]).toMatch(/display\/.+\.jpg$/);
  expect(await upload.mock.calls[2][1].text()).toBe('stripped');
});

it('matches the display copy of a see-through picture to its preview, and leaves a GIF moving', async () => {
  upload.mockReset().mockResolvedValue({ error: null });
  const png = await uploadPhoto(new File([new Uint8Array([0x89]), 'PNG\r\n\x1a\n'], 'drawing.png'), true);
  expect(upload.mock.calls[0][0]).toMatch(/^display\/.+\.webp$/);
  expect(photoDisplayUrl(png)).toContain(upload.mock.calls[0][0]);
  upload.mockClear();
  const gif = await uploadPhoto(new File(['GIF89a'], 'moving.gif'), true);
  expect(upload).toHaveBeenCalledTimes(2);
  expect(photoDisplayUrl(gif)).toBe(gif);
});

it('reuses the gallery copies after the original fails to upload', async () => {
  const stored = { error: null };
  upload.mockReset().mockResolvedValueOnce(stored).mockResolvedValueOnce(stored).mockResolvedValueOnce({ error: new Error('offline') }).mockResolvedValue(stored);
  const file = new File([new Uint8Array([255, 216, 255, 217])], 'photo.jpg');
  await expect(uploadPhoto(file, true)).rejects.toThrow('offline');
  const url = await uploadPhoto(file, true);
  expect(upload).toHaveBeenCalledTimes(4);
  expect(photoPreviewUrl(url)).toBe('https://example.org/photos/' + upload.mock.calls[1][0]);
});

it('refuses a HEIC this browser cannot draw, rather than store a blank', async () => {
  upload.mockReset().mockResolvedValue({ error: null });
  const file = new File([new Uint8Array([0, 0, 0, 12]), 'ftypheic'], 'photo.heic');
  await expect(uploadPhoto(file, true)).rejects.toThrow('cannot read HEIC');
  expect(upload).not.toHaveBeenCalled();
});
