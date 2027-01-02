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

/** How a piece names itself in a tab, a search result and a shared link. */
export const pieceMeta = (piece: { slug: string; title: string; excerpt: string | null }, appDescription: string) => ({
  path: thoughtAddress(piece),
  title: `${piece.title} · Thoughts`,
  description: piece.excerpt?.trim() || appDescription,
});

/** The rows a build may turn into files: an address is also a file name there, so it has to look like one. */
export const piecePages = (rows: readonly { slug: string; title: string; excerpt: string | null }[], appDescription: string) =>
  rows.filter(({ slug }) => slug !== '' && slug === slugOf(slug) && !RESERVED.includes(slug)).map((row) => pieceMeta(row, appDescription));
