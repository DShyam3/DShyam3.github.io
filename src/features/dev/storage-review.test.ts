import { expect, it, vi } from 'vitest';
import { compareFiles } from './storage-review';

vi.mock('@/integrations/supabase/client', () => ({ supabase: {} }));

it('keeps shared references, waits seven days and flags missing paths separately', () => {
  const files = ['used', 'old', 'recent', 'unknown'].map((path, i) => ({
    path, bytes: 32, modified: ['2026-12-01', '2026-12-05', '2026-12-06', ''][i],
  }));
  expect(compareFiles(files, ['used', 'used', null, 'missing'], Date.parse('2026-12-12'))).toEqual({
    review: [files[1]], recent: 2, missing: ['missing'], bytes: 32,
  });
});
