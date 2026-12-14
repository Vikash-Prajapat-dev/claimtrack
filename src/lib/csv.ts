// CSV for spreadsheets.

/** A cell starting with these is run as a formula by Excel, so it is made plain text. */
const formula = /^[=+\-@\t\r]/;

function cell(value: string | number | null | undefined): string {
  let text = value === null || value === undefined ? "" : String(value);
  if (formula.test(text)) text = `'${text}`;
  return /[",\r\n]/.test(text) ? `"${text.replaceAll('"', '""')}"` : text;
}

/** Starts with a byte-order mark so Excel reads Hindi correctly. */
export const toCsv = (rows: (string | number | null | undefined)[][]) =>
  `\uFEFF${rows.map((row) => row.map(cell).join(",")).join("\r\n")}\r\n`;
