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
