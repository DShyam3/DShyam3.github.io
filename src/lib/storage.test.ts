import { expect, it, vi } from 'vitest';
import { photoPreviewUrl, uploadPhoto } from './storage';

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
}));
vi.mock('@/lib/images/strip-metadata', () => ({ stripMetadata: () => new TextEncoder().encode('stripped') }));

it('uploads only a display copy for a cover and preserves old paths', async () => {
  upload.mockResolvedValue({ error: null });
  const url = await uploadPhoto(new File([new Uint8Array([255, 216, 255, 217])], 'photo.jpg'));
  expect(upload).toHaveBeenCalledOnce();
  expect(upload.mock.calls[0][1].type).toBe('image/webp');
  expect(photoPreviewUrl(url)).toBe(url);
});

it('reuses a gallery preview after the original fails to upload', async () => {
  upload.mockReset().mockResolvedValueOnce({ error: null }).mockResolvedValueOnce({ error: new Error('offline') }).mockResolvedValue({ error: null });
  const file = new File([new Uint8Array([255, 216, 255, 217])], 'photo.jpg');
  await expect(uploadPhoto(file, true)).rejects.toThrow('offline');
  const url = await uploadPhoto(file, true);
  expect(upload).toHaveBeenCalledTimes(3);
  expect(upload.mock.calls[2][1].type).toBe('image/jpeg');
  expect(await upload.mock.calls[2][1].text()).toBe('stripped');
  expect(photoPreviewUrl(url)).toBe('https://example.org/photos/' + upload.mock.calls[0][0]);
});

it('archives a verified HEIC original even if this browser cannot generate a preview', async () => {
  upload.mockReset().mockResolvedValue({ error: null });
  const file = new File([new Uint8Array([0, 0, 0, 12]), 'ftypheic'], 'photo.heic');
  const url = await uploadPhoto(file, true);
  expect(upload).toHaveBeenCalledOnce();
  expect(upload.mock.calls[0][1].type).toBe('image/heic');
  expect(await upload.mock.calls[0][1].text()).toBe('stripped');
  expect(photoPreviewUrl(url)).toBe(url);
});
