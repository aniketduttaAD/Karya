export type Row = Record<string, string>;

/** RFC 4180: quoted cells may hold commas, newlines and doubled quotes. */
export function parseCsv(text: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = '';
  let quoted = false;
  const s = text.replace(/^﻿/, '');
  for (let i = 0; i < s.length; i++) {
    const c = s[i]!;
    if (quoted) {
      if (c !== '"') cell += c;
      else if (s[i + 1] === '"') cell += s[++i];
      else quoted = false;
    } else if (c === '"') quoted = true;
    else if (c === ',') {
      row.push(cell);
      cell = '';
    } else if (c === '\n' || c === '\r') {
      if (c === '\r' && s[i + 1] === '\n') i++;
      rows.push([...row, cell]);
      row = [];
      cell = '';
    } else cell += c;
  }
  if (cell || row.length) rows.push([...row, cell]);
  return rows;
}

/** The first line names the columns. Blank lines inside stay, so row numbers still match the file. */
export function toRows(table: unknown[][]): Row[] {
  const [header, ...lines] = table;
  const names = (header ?? []).map((h) => String(h ?? '').trim());
  while (lines.length && lines.at(-1)!.every((v) => !String(v ?? '').trim())) lines.pop();
  return lines.map((line) =>
    Object.fromEntries(names.flatMap((n, i) => (n ? [[n, String(line[i] ?? '')]] : []))),
  );
}

export async function readRows(file: File): Promise<Row[]> {
  if (!/\.xlsx$/i.test(file.name)) return toRows(parseCsv(await file.text()));
  const { readSheet } = await import('read-excel-file/browser');
  // numbers stay as their written text, so a long barcode or code keeps every digit
  return toRows(await readSheet(file, { parseNumber: (text: string) => text }));
}

/** A cell that starts like a formula would run when the file is opened, so it is quoted away. */
export const toCsv = (rows: (string | number)[][]) =>
  rows
    .map((r) =>
      r
        .map(
          (v) =>
            `"${String(v)
              .replace(/^[=+\-@]/, "'$&")
              .replaceAll('"', '""')}"`,
        )
        .join(','),
    )
    .join('\r\n');
