import { describe, expect, it } from 'vitest';
import { buildHighDpiFaviconUrl } from '@/collections/link-icons';
import { iconForAddress } from './link-icon-field';

const favicon = buildHighDpiFaviconUrl;
const saved = { url: 'https://old.example/', icon: 'https://old.example/touch.png' };

describe('iconForAddress', () => {
  it('fills an empty icon', () => {
    expect(iconForAddress({ url: 'new.example', icon: '' })).toEqual({ icon: favicon('new.example') });
  });

  it('replaces the old site\'s icon when the address moves to another site', () => {
    for (const icon of [saved.icon, favicon('old.example'), favicon('apple.com')]) {
      expect(iconForAddress({ url: 'https://new.example/', icon }, { ...saved, icon })).toEqual({
        icon: favicon('new.example'),
      });
    }
  });

  it('follows a corrected address while adding', () => {
    expect(iconForAddress({ url: 'https://figma.com', icon: favicon('figm.com') })).toEqual({
      icon: favicon('figma.com'),
    });
  });

  it('keeps the icon while the site stays the same', () => {
    expect(iconForAddress({ url: 'https://www.old.example/page', icon: saved.icon }, saved)).toBeNull();
  });

  it('gives the saved icon back when the address returns', () => {
    expect(iconForAddress({ url: saved.url, icon: favicon('new.example') }, saved)).toEqual({ icon: saved.icon });
  });

  it('keeps an icon the owner uploaded or typed', () => {
    const upload = 'https://db.example/storage/v1/object/public/photos/a.png';
    expect(iconForAddress({ url: 'https://new.example/', icon: upload }, { ...saved, icon: upload })).toBeNull();
    expect(iconForAddress({ url: 'https://new.example/', icon: 'https://cdn.example/mine.png' }, saved)).toBeNull();
    expect(iconForAddress({ url: 'https://new.example/', icon: 'https://cdn.example/mine.png' })).toBeNull();
  });
});
