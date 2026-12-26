import { describe, expect, it } from 'vitest';
import { buildHighDpiFaviconUrl } from '@/collections/link-icons';
import { iconForAddress } from './link-icon-field';

const favicon = buildHighDpiFaviconUrl;
const was = 'https://old.example/';
const now = 'https://new.example/';
const saved = { url: was, icon: 'https://cdn.old.example/touch.png' };

describe('iconForAddress', () => {
  it('fills an empty icon', () => {
    expect(iconForAddress({ url: 'new.example', icon: '' }, '')).toEqual({ icon: favicon('new.example') });
  });

  it("replaces the old site's own icon when the address moves to another site", () => {
    const small = 'https://www.google.com/s2/favicons?domain=old.example&sz=64';
    for (const icon of [saved.icon, favicon('old.example'), small]) {
      expect(iconForAddress({ url: now, icon }, was, saved)).toEqual({ icon: favicon('new.example') });
    }
  });

  it('follows a corrected address while adding', () => {
    expect(iconForAddress({ url: 'https://figma.com', icon: favicon('figm.com') }, 'https://figm.com')).toEqual({
      icon: favicon('figma.com'),
    });
  });

  it('keeps the icon while the site stays the same', () => {
    const pasted = favicon('brand.example');
    expect(iconForAddress({ url: 'https://www.old.example/page', icon: saved.icon }, was, saved)).toBeNull();
    expect(iconForAddress({ url: was, icon: pasted }, was, saved)).toBeNull();
  });

  it('keeps an icon from anywhere else: it may be one the owner chose', () => {
    const upload = 'https://db.example/storage/v1/object/public/photos/a.png';
    for (const icon of [upload, 'https://cdn.example/mine.png', favicon('brand.example'), 'data:image/png;base64,AA==']) {
      expect(iconForAddress({ url: now, icon }, was, saved)).toBeNull();
    }
  });

  it('gives the saved icon back when the address returns', () => {
    expect(iconForAddress({ url: was, icon: favicon('new.example') }, now, saved)).toEqual({ icon: saved.icon });
  });

  it("drops the old site's icon for an address with none", () => {
    expect(iconForAddress({ url: 'mailto:a@example.com', icon: saved.icon }, was, saved)).toEqual({ icon: '' });
  });
});
