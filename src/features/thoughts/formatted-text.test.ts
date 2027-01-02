import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { MemoryRouter } from 'react-router-dom';
import { describe, expect, it } from 'vitest';
import { FormattedText } from './formatted-text';

/** The markup without its classes, which are not what is tested. */
const html = (text: string) => renderToStaticMarkup(createElement(MemoryRouter, null, createElement(FormattedText, { text })))
  .replace(/^<div[^>]*>|<\/div>$/g, '').replace(/ (class|tabindex|data-discover)="[^"]*"/g, '');

describe('FormattedText', () => {
  it('leaves plain text as paragraphs, with its own line breaks', () => {
    expect(html('One\ntwo\r\n\r\n\nThree * 4 * 5')).toBe('<p>One\ntwo</p><p>Three * 4 * 5</p>');
  });

  it('reads headings, lists, quotes and code', () => {
    expect(html('# Big\n## Same\n### Small\nText\n- a\n- b\n3. c\n4. d')).toBe(
      '<h3>Big</h3><h3>Same</h3><h4>Small</h4><p>Text</p><ul><li>a</li><li>b</li></ul><ol start="3"><li>c</li><li>d</li></ol>');
    expect(html('> Said\n>\n> - twice')).toBe('<blockquote><p>Said</p><ul><li>twice</li></ul></blockquote>');
    expect(html('```js\n# not a heading\n\n**x**\n```\nafter')).toBe('<pre><code># not a heading\n\n**x**</code></pre><p>after</p>');
  });

  it('closes what was left open', () => {
    expect(html('```\nlast')).toBe('<pre><code>last</code></pre>');
    expect(html('**half and [a](')).toBe('<p>**half and [a](</p>');
  });

  it('reads marks inside a line', () => {
    expect(html('**bold *both*** and `**code**`')).toBe('<p><strong>bold <em>both</em></strong> and <code>**code**</code></p>');
    expect(html('[out](https://example.com/a_(b)) [in](/books)')).toBe(
      '<p><a href="https://example.com/a_(b)" target="_blank" rel="noreferrer">out</a> <a href="/books">in</a></p>');
  });

  it('never makes HTML or a link that runs', () => {
    expect(html('<img src=x onerror=alert(1)>')).toBe('<p>&lt;img src=x onerror=alert(1)&gt;</p>');
    for (const address of ['javascript:alert(1)', 'data:text/html,x', '//evil.example', '/\\evil.example']) {
      expect(html(`[go](${address})`)).not.toContain('<a');
    }
  });
});
