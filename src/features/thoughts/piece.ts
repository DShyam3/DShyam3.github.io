/** Pages of Thoughts that are not pieces. The table refuses these addresses too (19_thoughts.sql). */
export const RESERVED = ['money-hub', 'year-in-hours'];

/** The address words for a title: "What I'd keep" gives "what-id-keep". Empty when nothing in it can be one. */
export const slugOf = (text: string): string =>
  text.normalize('NFKD').replace(/[\u0300-\u036f'’]/g, '').toLowerCase()
    .replace(/[^a-z0-9]+/g, '-').slice(0, 100).replace(/^-|-$/g, '');

export const thoughtAddress = ({ slug }: { slug: string }): string => `/thoughts/${slug}`;

const LONDON_DAY = new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/London', year: 'numeric', month: '2-digit', day: '2-digit' });

/** The day in the UK, wherever this is read: the database opens a piece by the same day. */
export const londonToday = (now = new Date()): string => LONDON_DAY.format(now);

/** Null once visitors can read it. */
export const pieceState = (publishedOn: string | null, today: string): 'draft' | 'scheduled' | null =>
  publishedOn === null ? 'draft' : publishedOn > today ? 'scheduled' : null;
