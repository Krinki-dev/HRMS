/**
 * Parse CSV text using RFC 4180-style quoting.
 * Supports escaped quotes, commas and line breaks inside quoted fields.
 */
export function parseCsvRecords(input) {
  if (typeof input !== 'string' || input.trim() === '') {
    return { error: 'File is empty or has no data rows.' };
  }

  const text = input.replace(/^\uFEFF/, '');
  const records = [];
  let record = [];
  let field = '';
  let quoted = false;
  let closedQuote = false;

  for (let i = 0; i < text.length; i += 1) {
    const char = text[i];
    if (quoted) {
      if (char === '"') {
        if (text[i + 1] === '"') {
          field += '"';
          i += 1;
        } else {
          quoted = false;
          closedQuote = true;
        }
      } else {
        field += char;
      }
      continue;
    }

    if (closedQuote && char !== ',' && char !== '\r' && char !== '\n' && char !== ' ' && char !== '\t') {
      return { error: 'Invalid CSV: unexpected character after a closing quote.' };
    }
    if (char === '"' && field.length === 0 && !closedQuote) {
      quoted = true;
    } else if (char === ',' ) {
      record.push(field.trim());
      field = '';
      closedQuote = false;
    } else if (char === '\n' || char === '\r') {
      if (char === '\r' && text[i + 1] === '\n') i += 1;
      record.push(field.trim());
      if (record.some((value) => value !== '')) records.push(record);
      record = [];
      field = '';
      closedQuote = false;
    } else {
      if (closedQuote && (char === ' ' || char === '\t')) continue;
      field += char;
    }
  }

  if (quoted) return { error: 'Invalid CSV: an opening quote was not closed.' };
  record.push(field.trim());
  if (record.some((value) => value !== '')) records.push(record);
  if (records.length < 2) return { error: 'File is empty or has no data rows.' };

  const width = records[0].length;
  const invalidRow = records.findIndex((row, index) => index > 0 && row.length > width);
  if (invalidRow >= 0) return { error: `Invalid CSV: row ${invalidRow + 1} has more columns than the header.` };

  return { records: records.map((row) => [...row, ...Array(Math.max(0, width - row.length)).fill('')]) };
}
