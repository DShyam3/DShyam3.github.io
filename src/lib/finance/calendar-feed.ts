/**
 * The money calendar as a file Apple and Google Calendar subscribe to (iCalendar, RFC 5545).
 * Anyone with its address can read it, so it is built from names and dates alone: no sum, id or account goes in.
 */
import { epochDay, isoOfEpochDay } from './dates';
import { brandOf } from './merchant-category';
import type { MoneyDay } from './money-calendar';

export interface FeedEvent { date: string; name: string }

/** The only words that keep a number: "O2", "7-Eleven", "1Password". */
const NUMBER_IN_NAME = /^(?:\p{L}+-?\d|7-Eleven|1Password)[,;:.]?$/iu;
const CURRENCY = /^\P{L}*(?:GBP|USD|EUR)\P{L}*$/iu;

/**
 * A name can carry a price or, from the bank's text, an account or card number, in more shapes than can be listed.
 * So every word with a number goes: "Channel 4" loses its 4, because "Gym 4" may be a sum.
 */
const publicName = (name: string): string => {
  const kept = name
    .replace(/[\p{Cc}\p{Cs}]/gu, ' ')
    .replace(/\p{Sc}/gu, ' $&')
    .split(/\s+/)
    .filter(word => !CURRENCY.test(word) && (!/[\p{N}\p{Sc}]/u.test(word) || NUMBER_IN_NAME.test(word)))
    .join(' ')
    .replace(/^[\s*#:;,.–−-]+|[\s*#:;,–−-]+$/g, '');
  return /\p{L}/u.test(kept) ? kept : '';
};

/**
 * Bills, pay and what usually leaves. Two of one name on one day say no more than one. What repeats without being a bill
 * is named by the bank, and may be a person: only a known brand or the owner's own card goes in, until it is saved as a bill.
 */
export function feedEvents(days: readonly MoneyDay[], billName: (id: string) => string | undefined): FeedEvent[] {
  return days.flatMap(day => {
    const names = new Set([
      ...(day.pay ? ['Payday'] : []),
      ...day.bills.map(bill => publicName(billName(bill.billId) ?? '')),
      ...day.expected
        .filter(item => item.cardId !== undefined || brandOf(item.name) !== null)
        .flatMap(item => {
          const clean = publicName(item.name);
          if (!clean) return [];
          return [item.cardBasis === 'statement' ? `${clean} (statement due)` : `${clean} (expected)`];
        }),
    ]);
    names.delete('');
    return [...names].map(name => ({ date: day.date, name }));
  });
}

const text = (value: string) => value.replace(/[\\;,]/g, '\\$&');

/** A line is 75 bytes at most, and goes on after a line break and a space. */
function fold(line: string): string {
  const encoder = new TextEncoder();
  let [out, bytes] = ['', 0];
  for (const letter of line) {
    const size = encoder.encode(letter).length;
    if (bytes + size > 75) { out += '\r\n '; bytes = 1; }
    out += letter;
    bytes += size;
  }
  return out;
}

/** `link` is where an event opens. The same events on the same day give the same file. */
export function calendarFile(events: readonly FeedEvent[], today: string, link: (date: string) => string): string {
  const compact = (date: string) => date.replace(/-/g, '');
  const lines = [
    'BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Money calendar//EN', 'CALSCALE:GREGORIAN', 'METHOD:PUBLISH',
    'X-WR-CALNAME:Money', 'REFRESH-INTERVAL;VALUE=DURATION:PT12H', 'X-PUBLISHED-TTL:PT12H',
    ...events.flatMap(({ date, name }) => [
      'BEGIN:VEVENT',
      `UID:${compact(date)}-${encodeURIComponent(name)}@money`,
      `DTSTAMP:${compact(today)}T000000Z`,
      `DTSTART;VALUE=DATE:${compact(date)}`,
      `DTEND;VALUE=DATE:${compact(isoOfEpochDay(epochDay(date)! + 1))}`,
      `SUMMARY:${text(name)}`,
      `URL:${link(date)}`,
      'TRANSP:TRANSPARENT',
      'END:VEVENT',
    ]),
    'END:VCALENDAR',
  ];
  return `${lines.map(fold).join('\r\n')}\r\n`;
}
