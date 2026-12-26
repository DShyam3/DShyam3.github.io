import { describe, expect, it } from 'vitest';
import { calendarFile, feedEvents } from './calendar-feed';
import type { MoneyDay } from './money-calendar';

const day = (date: string, more: Partial<MoneyDay> = {}): MoneyDay =>
  ({ date, out: 0, in: 0, payments: [], bills: [], expected: [], pay: null, left: null, off: null, bankHoliday: null, ...more });
const usual = (name: string) => ({ id: 'account-77|123.45', name, amount: 123.45, comesBack: false, paymentId: 'p1' });
const link = (date: string) => `https://example.com/finance?day=${date}`;
const days = [
  day('2026-12-24', { out: 987.65, left: 4321.09, pay: { amount: 2345.67, landed: false }, bills: [{ billId: 'rent', amount: 876.54, state: 'due' }, { billId: 'gone', amount: 1, state: 'due' }] }),
  day('2026-12-31', { expected: [usual('Netflix £12.99'), usual('Netflix (GBP 5)'), { ...usual('Everyday card'), cardId: 'c1' }, usual('John Smith')], bankHoliday: 'A holiday' }),
];
const events = feedEvents(days, id => ({ rent: 'Rent, flat; one £876.54' })[id]);

describe('the calendar feed', () => {
  it('names bills, pay and what is expected, once a day each', () => {
    expect(events).toEqual([
      { date: '2026-12-24', name: 'Payday' },
      { date: '2026-12-24', name: 'Rent, flat; one' },
      { date: '2026-12-31', name: 'Netflix (expected)' },
      { date: '2026-12-31', name: 'Everyday card (expected)' },
    ]);
  });

  it('holds no amount and no id', () => {
    const file = calendarFile(events, '2026-12-22', link);
    for (const secret of ['£', 'GBP', '987', '4321', '2345', '876', '123.45', '12.99', 'account-77', 'p1', 'c1', 'John']) expect(file).not.toContain(secret);
  });

  it.each([
    ['20-11-33 12345678', null], ['1234 5678 9012 3456', null], ['850.00', null], ['Netflix 12.99', 'Netflix'], ['Rent 850', 'Rent'],
    ['Phone 99p', 'Phone'], ['Phone 35', 'Phone'], ['Loan £1.2k', 'Loan'], ['Standing order 12345678 Landlord', 'Standing order Landlord'], ['Card ****4321', 'Card'],
    ['Gym\x07\ud800 club', 'Gym club'], ['24 Gym', 'Gym'], ['Channel 4', 'Channel'], ['7-Eleven', '7-Eleven'], ['O2', 'O2'], ['1Password', '1Password'],
    ['Gym £35pm', 'Gym'], ['Rent £850pcm', 'Rent'], ['Rent£850', 'Rent'], ['Gym 20pcm', 'Gym'], ['Gym (35)', 'Gym'], ['Gym ¥50', 'Gym'], ['Gym £5', 'Gym'], ['Gym 5', 'Gym'],
    ['20 11 33 Landlord', 'Landlord'], ['Landlord 20 11 33', 'Landlord'], ['Phone 35 pounds', 'Phone pounds'], ['Gym GBP5', 'Gym'], ['Gym (GBP 5)', 'Gym'], ['Gym 5weekly', 'Gym'], ['Café (joint)', 'Café (joint)'],
  ])('shows a bill saved as %j as %j', (saved, shown) => {
    expect(feedEvents([days[0]!], id => (id === 'rent' ? saved : undefined)).map(e => e.name)).toEqual(['Payday', ...(shown ? [shown] : [])]);
  });

  it('writes whole days, over a year end, with commas escaped', () => {
    const lines = calendarFile(events, '2026-12-22', link).split('\r\n');
    expect(lines).toContain('SUMMARY:Rent\\, flat\\; one');
    expect(lines).toContain('DTSTART;VALUE=DATE:20261231');
    expect(lines).toContain('DTEND;VALUE=DATE:20270101');
    expect(lines).toContain('URL:https://example.com/finance?day=2026-12-24');
    expect(new Set(lines.filter(line => line.startsWith('UID:'))).size).toBe(4);
  });

  it('breaks long lines at 75 bytes, never inside a letter', () => {
    const name = 'Café 🏠 '.repeat(20).trim();
    const file = calendarFile([{ date: '2026-12-24', name }], '2026-12-22', link);
    for (const line of file.split('\r\n')) expect(new TextEncoder().encode(line).length).toBeLessThanOrEqual(75);
    expect(file.replace(/\r\n /g, '')).toContain(`SUMMARY:${name}\r\n`);
  });
});
