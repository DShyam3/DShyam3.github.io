import { describe, expect, it, vi } from 'vitest';
import { inventoryCollection } from './inventory';

vi.mock('@/integrations/supabase/client', () => ({ supabase: {} }));

const field = (name: string) => inventoryCollection.fields.find((f) => f.name === name)!;

describe('inventory form', () => {
  it('does not offer EDC as a category, which would file an item where no category shows it', () => {
    const keys = field('category').options!.map((option) => option.key);
    expect(keys).toContain('tech');
    expect(keys).not.toContain('edc');
  });
});
