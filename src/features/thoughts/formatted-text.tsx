import type { ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { safeHref } from '@/lib/safe-url';

/**
 * A piece's text with a small set of Markdown marks: headings, lists, quotes, code, links, bold and italic.
 * It builds elements and never HTML, so a tag somebody typed is shown as its letters.
 */
const LINK = 'rounded underline underline-offset-4 focus-visible:ring-2 focus-visible:ring-ring';
const INLINE = /`([^`]+)`|\[([^\]]+)\]\(([^()\s]+(?:\([^()\s]*\)[^()\s]*)*)\)|\*\*(\S(?:.*?\S)?)\*\*(?!\*)|\*(\S(?:.*?\S)?)\*/g;

function inline(text: string): ReactNode[] {
  const parts: ReactNode[] = [];
  let from = 0;
  for (const match of text.matchAll(INLINE)) {
    const [whole, code, label, address, bold, italic] = match;
    parts.push(text.slice(from, match.index));
    from = match.index + whole.length;
    const key = match.index;
    if (code) parts.push(<code key={key} className="rounded bg-muted px-1">{code}</code>);
    else if (bold) parts.push(<strong key={key}>{inline(bold)}</strong>);
    else if (italic) parts.push(<em key={key}>{inline(italic)}</em>);
    else if (/^\/(?![/\\])/.test(address)) parts.push(<Link key={key} to={address} className={LINK}>{label}</Link>);
    else {
      const href = safeHref(address);
      parts.push(href ? <a key={key} href={href} target="_blank" rel="noreferrer" className={LINK}>{label}</a> : whole);
    }
  }
  return [...parts, text.slice(from)].filter((part) => part !== '');
}

const FENCE = /^```/;
const HEADING = /^(#{1,3})\s+(.+)$/;
const QUOTE = /^>\s?/;
const BULLET = /^[-*]\s+/;
const NUMBER = /^\d{1,9}[.)]\s+/;
const starts = (line: string) => [FENCE, HEADING, QUOTE, BULLET, NUMBER].some((mark) => mark.test(line));

/** shortcut: lists are one level deep, until a piece needs a list inside a list. */
function blocks(lines: string[]): ReactNode[] {
  const out: ReactNode[] = [];
  let at = 0;
  const take = (fits: (line: string) => boolean) => {
    const from = at;
    while (at < lines.length && fits(lines[at])) at += 1;
    return lines.slice(from, at);
  };
  while (at < lines.length) {
    const key = at;
    const line = lines[at];
    const heading = HEADING.exec(line);
    if (!line.trim()) at += 1;
    else if (FENCE.test(line)) {
      at += 1;
      const code = take((next) => !FENCE.test(next));
      at += 1;
      // Focusable, so a line wider than the page can be scrolled with the keys.
      out.push(<pre key={key} tabIndex={0} className="overflow-x-auto rounded-lg bg-muted p-4 text-sm focus-visible:ring-2 focus-visible:ring-ring"><code>{code.join('\n')}</code></pre>);
    } else if (heading) {
      at += 1;
      // The title is the page's own heading, so the largest here comes after it.
      const Tag = heading[1].length < 3 ? 'h3' : 'h4';
      out.push(<Tag key={key} className={Tag === 'h3' ? 'pt-4 text-lg font-bold' : 'pt-2 text-base font-bold'}>{inline(heading[2])}</Tag>);
    } else if (QUOTE.test(line)) {
      out.push(<blockquote key={key} className="space-y-4 border-l-2 border-primary pl-4 text-muted-foreground">{blocks(take((next) => QUOTE.test(next)).map((next) => next.replace(QUOTE, '')))}</blockquote>);
    } else if (BULLET.test(line) || NUMBER.test(line)) {
      const mark = BULLET.test(line) ? BULLET : NUMBER;
      const items = take((next) => mark.test(next)).map((next, index) => <li key={index}>{inline(next.replace(mark, ''))}</li>);
      out.push(mark === BULLET
        ? <ul key={key} className="list-disc space-y-2 pl-6">{items}</ul>
        : <ol key={key} start={parseInt(line, 10)} className="list-decimal space-y-2 pl-8">{items}</ol>);
    } else {
      out.push(<p key={key} className="whitespace-pre-wrap">{inline(take((next) => next.trim() !== '' && !starts(next)).join('\n'))}</p>);
    }
  }
  return out;
}

export const FormattedText = ({ text }: { text: string }) => (
  <div className="space-y-4 break-words text-base leading-relaxed">{blocks(text.replace(/\r\n?/g, '\n').split('\n'))}</div>
);
