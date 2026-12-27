import { describe, expect, it, vi } from 'vitest';
import { booksCollection, type BookRow } from '@/features/books/books';
import { beliefsCollection } from '@/features/beliefs/beliefs';
import { inventoryCollection } from '@/features/inventory/inventory';
import type { InventoryRow } from '@/features/inventory/types';
import { storedImageUrl, type ImageCacheRow } from '@/lib/images/image-cache';
import { firstPictures } from './warm-pictures';

vi.mock('@/integrations/supabase/client', () => ({
  supabase: { storage: { from: () => ({ getPublicUrl: (path: string) => ({ data: { publicUrl: `https://backend.example/${path}` } }) }) } },
}));

const book = (id: string, category: string, cover_url: string | null) => ({ id, title: id, author: 'A. Writer', category, cover_url }) as BookRow;
const copy = (source_url: string, storage_path: string | null) => ({ source_url, storage_path }) as ImageCacheRow;

describe('firstPictures', () => {
  it('takes the book being read, then the shelf the page opens on, each cover once', () => {
    const rows = [
      book('read', 'completed', 'http://covers.example/1.jpg'), book('later', 'future', 'https://covers.example/2.jpg'),
      book('bare', 'completed', null), book('now', 'reading', 'https://covers.example/3.jpg'), book('twin', 'completed', 'https://covers.example/3.jpg'),
    ];
    expect(firstPictures(booksCollection, rows, [])).toEqual(['https://covers.example/3.jpg', 'https://covers.example/1.jpg']);
  });

  it('stops at the first two dozen', () => {
    expect(firstPictures(booksCollection, Array.from({ length: 60 }, (_, n) => book(`${n}`, 'completed', `https://covers.example/${n}.jpg`)), [])).toHaveLength(24);
  });

  it('asks for our own copy of a cleaned picture on the view the page opens on, and leaves one without a copy to its card', () => {
    const rows = [1, 2, 3].map((n) => ({ id: `${n}`, name: `${n}`, category: 'tech', is_wishlist: false, is_edc: n > 1, image: `https://shop.example/${n}.jpg` }) as unknown as InventoryRow);
    const copies = [copy('https://shop.example/1.jpg', 'v5/1.webp'), copy('https://shop.example/2.jpg', null), copy('https://shop.example/3.jpg', 'v5/3.webp')];
    expect(firstPictures(inventoryCollection, rows, copies)).toEqual([storedImageUrl('v5/3.webp')]);
  });

  it('asks for nothing where a page has no pictures', () => {
    expect(firstPictures(beliefsCollection, [{ id: '1' } as never], [])).toEqual([]);
  });
});
