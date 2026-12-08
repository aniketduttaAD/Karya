export interface Checked<T> {
  good: T[];
  errors: { row: number; message: string }[];
}

/** Every row is judged on its own, so one bad line never hides the rest. Row numbers match the file. */
export function checkRows<T extends { code?: string | undefined }>(
  rows: Record<string, string>[],
  parse: (row: Record<string, string>) => { value: T } | { problem: string },
): Checked<T> {
  const good: T[] = [];
  const errors: Checked<T>['errors'] = [];
  const seen = new Map<string, number>();
  rows.forEach((raw, i) => {
    const line = i + 2; // the header is line 1
    const row = Object.fromEntries(Object.entries(raw).map(([k, v]) => [k.trim().toLowerCase(), v.trim()]));
    const result = parse(row);
    if ('problem' in result) return void errors.push({ row: line, message: result.problem });
    const code = result.value.code;
    const first = code ? seen.get(code) : undefined;
    if (first) return void errors.push({ row: line, message: `Code is repeated from row ${first}` });
    if (code) seen.set(code, line);
    good.push(result.value);
  });
  return { good, errors };
}
