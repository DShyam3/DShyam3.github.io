import { beforeEach, describe, expect, it, vi } from 'vitest';

const invoke = vi.fn();
vi.mock('@/integrations/supabase/client', () => ({ supabase: { functions: { invoke } } }));

const { fetchProduct, productName } = await import('./product-link');

const page = (title: string | null, image: string | null = null) => ({ data: { ok: true, article: { title, image } }, error: null });

beforeEach(() => invoke.mockReset());

describe('productName', () => {
  it("takes off the shop's name, and a department after its domain", () => {
    expect(productName('Desk Lamp | Example Shop', 'www.example.com')).toBe('Desk Lamp');
    expect(productName('Example.co.uk: Desk Lamp', 'www.example.co.uk')).toBe('Desk Lamp');
    expect(productName('Desk Lamp : Example.co.uk: Home & Kitchen', 'www.example.co.uk')).toBe('Desk Lamp');
    expect(productName('Desk Lamp - ExampleShop UK', 'exampleshop.co.uk')).toBe('Desk Lamp');
  });

  it('keeps a name with a dash or a colon in it', () => {
    expect(productName('Desk Lamp - Matte Black', 'www.example.com')).toBe('Desk Lamp - Matte Black');
    expect(productName('Lamp: Clip-On Edition | Example', 'example.com')).toBe('Lamp: Clip-On Edition');
    expect(productName('Example Lamp', 'example.com')).toBe('Example Lamp');
  });

  it('leaves a price out, as everyone can read the name', () => {
    expect(productName('Desk Lamp - £49.99 | Example Shop', 'example.com')).toBe('Desk Lamp');
    expect(productName('£49.99 - Desk Lamp - Matte Black', 'example.com')).toBe('Desk Lamp - Matte Black');
    expect(productName('£49.99', 'example.com')).toBe('');
  });

  it('finds no name on a refusal page or a title that is only the shop', () => {
    for (const title of ['Access Denied', 'Just a moment...', 'Robot or human?', 'Attention Required! | Cloudflare', 'Example.com']) {
      expect(productName(title, 'www.example.com')).toBe('');
    }
  });
});

describe('fetchProduct', () => {
  it("fills the name and the page's picture, nothing else", async () => {
    invoke.mockResolvedValueOnce(page('Desk Lamp', 'https://img.example/lamp.jpg'));
    expect(await fetchProduct('example.com/lamp')).toEqual({ name: 'Desk Lamp', image: 'https://img.example/lamp.jpg' });
    expect(invoke).toHaveBeenCalledTimes(1);
  });

  it('asks item-image for an https picture when the page shares none', async () => {
    invoke.mockResolvedValueOnce(page('Desk Lamp')).mockResolvedValueOnce({
      data: { ok: true, images: ['http://img.example/a.jpg', 'https://img.example/b.jpg'] },
    });
    expect(await fetchProduct('https://example.com/lamp')).toEqual({ name: 'Desk Lamp', image: 'https://img.example/b.jpg' });
  });

  it('keeps the name when no picture can be had', async () => {
    invoke.mockResolvedValueOnce(page('Desk Lamp')).mockResolvedValueOnce({ data: null, error: new Error('no') });
    expect(await fetchProduct('https://example.com/lamp')).toEqual({ name: 'Desk Lamp' });
  });

  it('fills nothing from a refusal page, and reads only http links', async () => {
    invoke.mockResolvedValueOnce(page('Access Denied', 'https://img.example/x.jpg'));
    expect(await fetchProduct('https://example.com/lamp')).toEqual({});
    expect(await fetchProduct('ftp://example.com/lamp')).toBeNull();
    expect(invoke).toHaveBeenCalledTimes(1);
  });

  it('throws when the page could not be read', async () => {
    invoke.mockResolvedValueOnce({ data: { ok: false, reason: 'challenged' }, error: null });
    await expect(fetchProduct('https://example.com/lamp')).rejects.toThrow();
  });
});
