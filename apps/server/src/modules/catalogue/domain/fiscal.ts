/** The fiscal year containing a date, for a year that begins on the 1st of `startMonth`. */
export function fiscalYear(date: string, startMonth: number) {
  const [year, month] = date.split('-').map(Number) as [number, number];
  const first = month >= startMonth ? year : year - 1;
  const iso = (d: Date) => d.toISOString().slice(0, 10);
  return {
    label: startMonth === 1 ? String(first) : `${first}-${String((first + 1) % 100).padStart(2, '0')}`,
    startsOn: iso(new Date(Date.UTC(first, startMonth - 1, 1))),
    endsOn: iso(new Date(Date.UTC(first + 1, startMonth - 1, 0))),
  };
}
