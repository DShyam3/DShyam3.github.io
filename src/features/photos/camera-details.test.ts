import { expect, it, vi } from 'vitest';
import { cameraDetails } from './camera-details';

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
