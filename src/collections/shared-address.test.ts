import { describe, expect, it } from 'vitest';
import { sharedAddress } from './shared-address';

describe('sharedAddress', () => {
  it('reads an address pasted as it stands, its own query included', () => {
    expect(sharedAddress('?save=https://news.example/a?x=1&y=2')).toBe('https://news.example/a?x=1&y=2');
    expect(sharedAddress('?save=https://forum.example/#/post/12')).toBe('https://forum.example/#/post/12');
    expect(sharedAddress('?status=unread&save=http://news.example/a%20b')).toBe('http://news.example/a%20b');
  });

  it('reads an encoded one, and one with words before it', () => {
    expect(sharedAddress('?save=https%3A%2F%2Fnews.example%2Fa%3Fx%3D1%26y%3Da%2520b')).toBe('https://news.example/a?x=1&y=a%20b');
    expect(sharedAddress('?save=A%20good%20read%20https%3A%2F%2Fnews.example%2Fa')).toBe('https://news.example/a');
    expect(sharedAddress('?save=A%20good%20read%20https://news.example/a')).toBe('https://news.example/a');
  });

  it('gives nothing for anything else', () => {
    for (const search of ['', '?save=', '?open=1', '?autosave=https://a.example', '?save=javascript:alert(1)', '?save=%E0%A4%A']) {
      expect(sharedAddress(search)).toBeNull();
    }
  });
});
