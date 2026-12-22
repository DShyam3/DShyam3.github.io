/**
 * RFC 4180-style rows, including quoted commas and newlines. A stray quote is
 * read as best it can be, unless `strict` asks for an error instead.
 */
export const parseDelimitedRows = (text: string, delimiter: string, strict = false): string[][] => {
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = '';
  let quoted = false;
  let closed = false;
  const malformed = () => new Error('Malformed CSV quoting. Export the file again.');

  for (let index = 0; index < text.length; index += 1) {
    const char = text[index];
    if (char === '"') {
      if (quoted && text[index + 1] === '"') {
        cell += '"';
        index += 1;
      } else {
        if (strict && !quoted && (cell || closed)) throw malformed();
        closed = quoted;
        quoted = !quoted;
      }
    } else if (char === delimiter && !quoted) {
      row.push(cell);
      cell = '';
      closed = false;
    } else if ((char === '\n' || char === '\r') && !quoted) {
      if (char === '\r' && text[index + 1] === '\n') index += 1;
      row.push(cell);
      if (row.some(value => value.trim())) rows.push(row);
      row = [];
      cell = '';
      closed = false;
    } else {
      if (strict && closed && char.trim()) throw malformed();
      cell += char;
    }
  }
  if (strict && quoted) throw malformed();
  row.push(cell);
  if (row.some(value => value.trim())) rows.push(row);
  return rows;
};

export type Cell = string | number | null | undefined;

/**
 * Text a spreadsheet would run as a formula is made plain by a leading quote mark:
 * a payee or a note comes from outside, and `=HYPERLINK(...)` must stay words.
 * Numbers are written as numbers, so a minus amount still adds up.
 */
const plain = (cell: Cell): string =>
  cell === null || cell === undefined ? ''
    : typeof cell === 'number' ? (Number.isFinite(cell) ? String(cell) : '')
    : /^[\s]*[=+\-@]/.test(cell) ? `'${cell}` : cell;

/** Rows as a CSV file, quoted only where it must be. */
export const csvOf = (rows: readonly (readonly Cell[])[]): string =>
  rows.map(row => row.map(cell => {
    const text = plain(cell);
    return /[",\r\n]|^\s|\s$/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
  }).join(',')).join('\r\n');

/** Rows to paste into a spreadsheet: a tab moves to the next cell, so none may be inside one, and a cell opening with a quote mark would run on to the next. */
export const tsvOf = (rows: readonly (readonly Cell[])[]): string =>
  rows.map(row => row.map(cell => {
    const text = plain(cell).replace(/\s+/g, ' ');
    return text.startsWith('"') ? `"${text.replace(/"/g, '""')}"` : text;
  }).join('\t')).join('\n');
