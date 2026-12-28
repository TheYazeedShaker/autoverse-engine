// A CSV file a spreadsheet opens as text (A9's export). A lead's name or city is whatever a stranger
// typed, so a value that a spreadsheet would run as a formula is made plain text: one that starts with
// = + - @ (or their full-width forms), a tab or a line break, spaces before it included, gets a leading
// apostrophe. That covers phones written with a plus too, which also keeps their digits.
//
// Every value is quoted, quotes are doubled, and rows end as RFC 4180 has them. The byte-order mark
// makes Excel read Arabic names as UTF-8.

const FORMULA = /^\s*[=+\-@＝＋－＠]|^[\t\r\n]/;

function cell(value: string | number | null): string {
  if (value === null) return '""';
  const text = String(value);
  const safe = typeof value === "string" && FORMULA.test(text) ? `'${text}` : text;
  return `"${safe.replaceAll('"', '""')}"`;
}

export function toCsv(
  header: readonly string[],
  rows: readonly (readonly (string | number | null)[])[],
): string {
  return `\uFEFF${[header, ...rows].map((row) => `${row.map(cell).join(",")}\r\n`).join("")}`;
}
