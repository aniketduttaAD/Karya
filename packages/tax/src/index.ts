// Totals and tax, shared by the server and the browser preview. The server's answer is the one that counts.
// Order: line amount, remove inclusive tax, document discount, taxes in row order, rounding, advance.
import { Money, Qty } from '@erp/money';
import { Decimal } from 'decimal.js';

const D = Decimal.clone({ precision: 40, rounding: Decimal.ROUND_HALF_EVEN });
type Dec = InstanceType<typeof D>;

export type ChargeType = 'actual' | 'on_net' | 'on_previous_amount' | 'on_previous_total' | 'on_qty';

export interface TaxRow {
  component: string;
  chargeType: ChargeType;
  /** Percent, or money per unit for on_qty, or the whole charge for actual. */
  rate: string;
  inclusive?: boolean;
  /** Position (0-based) of the earlier row that on_previous_* builds on. */
  ref?: number;
}

export interface Line {
  qty: string;
  rate: string;
  discountPct?: string;
  taxes?: TaxRow[];
}

export interface DocumentInput {
  currency: string;
  precision?: number;
  lines: Line[];
  discount?: { on: 'net' | 'total' } & ({ amount: string } | { pct: string });
  /** Round the grand total to this step, for example "1" or "0.05". */
  roundTo?: string;
  advance?: string;
}

export interface Totals {
  lines: { amount: string; net: string; taxes: { component: string; rate: string; amount: string }[] }[];
  netTotal: string;
  taxes: { component: string; rate: string; base: string; amount: string }[];
  taxTotal: string;
  discount: string;
  grandTotal: string;
  rounding: string;
  roundedTotal: string;
  outstanding: string;
}

const dec = (value: string): Dec => {
  if (!/^\d+(\.\d+)?$/.test(value)) throw new Error(`Not a positive decimal string: ${value}`);
  return new D(value);
};
const sum = (values: Dec[]) => values.reduce((a, b) => a.plus(b), new D(0));

function check(rows: TaxRow[]): void {
  rows.forEach((row, i) => {
    if (!row.chargeType.startsWith('on_previous')) return;
    if (row.ref === undefined || row.ref < 0 || row.ref >= i)
      throw new Error(`${row.component} must build on an earlier tax row`);
    if (row.inclusive && !rows[row.ref]!.inclusive)
      throw new Error(`${row.component} is inclusive, so the row it builds on must be too`);
  });
}

/** How much of one unit of net each inclusive row is worth, so the tax can be taken back out of a price. */
function netOf(amount: Dec, qty: Dec, rows: TaxRow[]): Dec {
  const share: Dec[] = [];
  let fixed = new D(0);
  rows.forEach((row, i) => {
    const r = dec(row.rate).div(100);
    let s = new D(0);
    if (row.inclusive) {
      if (row.chargeType === 'actual')
        throw new Error(`${row.component}: a fixed charge cannot be inclusive`);
      if (row.chargeType === 'on_qty') fixed = fixed.plus(qty.times(dec(row.rate)));
      if (row.chargeType === 'on_net') s = r;
      if (row.chargeType === 'on_previous_amount') s = r.times(share[row.ref!]!);
      if (row.chargeType === 'on_previous_total') s = r.times(sum(share.slice(0, row.ref! + 1)).plus(1));
    }
    share[i] = s;
  });
  return amount.minus(fixed).div(sum(share).plus(1));
}

export function calculate(input: DocumentInput): Totals {
  const precision = input.precision ?? 2;
  const round = (v: Dec) => v.toDecimalPlaces(precision, Decimal.ROUND_HALF_UP);
  const money = (v: Dec) => v.toFixed(precision);
  const split = (total: Dec, weights: Dec[]): Dec[] =>
    total.isZero() || sum(weights).isZero()
      ? weights.map(() => new D(0))
      : Money.of(money(total), input.currency, precision)
          .allocate(weights.map((w) => Qty.of(w.toFixed())))
          .map((m) => new D(m.toString()));

  const lines = input.lines.map((line) => {
    const rows = line.taxes ?? [];
    check(rows);
    const qty = dec(line.qty);
    const pct = dec(line.discountPct ?? '0');
    if (pct.gt(100)) throw new Error('A line discount cannot be more than 100%');
    const amount = round(qty.times(dec(line.rate)).times(new D(100).minus(pct)).div(100));
    const net = round(netOf(amount, qty, rows));
    if (net.isNegative()) throw new Error('Included tax is more than the price');
    return { qty, rows, amount, net, included: rows.some((r) => r.inclusive) };
  });

  const documentDiscount = (base: Dec) => {
    const d = input.discount;
    if (!d) return new D(0);
    const value = 'pct' in d ? round(base.times(dec(d.pct)).div(100)) : round(dec(d.amount));
    if (value.gt(base)) throw new Error('The discount is more than the total');
    return value;
  };
  const netDiscount =
    input.discount?.on === 'net' ? documentDiscount(sum(lines.map((l) => l.net))) : new D(0);
  const cuts = split(
    netDiscount,
    lines.map((l) => l.net),
  );
  const nets = lines.map((l, i) => l.net.minus(cuts[i]!));

  // a fixed charge is one amount for the document, shared over the lines that carry it
  const actual = new Map<string, Dec[]>();
  lines.forEach((l) =>
    l.rows.forEach((row, i) => {
      if (row.chargeType !== 'actual') return;
      const key = `${i}:${row.component}:${row.rate}`;
      if (actual.has(key)) return;
      const weights = lines.map((o, n) =>
        o.rows[i]?.chargeType === 'actual' && `${i}:${o.rows[i]!.component}:${o.rows[i]!.rate}` === key
          ? nets[n]!
          : new D(0),
      );
      actual.set(key, split(round(dec(row.rate)), weights));
    }),
  );

  const taxed = lines.map((l, n) => {
    const net = nets[n]!;
    const amounts: Dec[] = [];
    const bases: Dec[] = [];
    l.rows.forEach((row, i) => {
      const r = dec(row.rate);
      let base = net;
      if (row.chargeType === 'on_previous_amount') base = amounts[row.ref!]!;
      if (row.chargeType === 'on_previous_total') base = net.plus(sum(amounts.slice(0, row.ref! + 1)));
      bases[i] = base;
      amounts[i] =
        row.chargeType === 'actual'
          ? actual.get(`${i}:${row.component}:${row.rate}`)![n]!
          : row.chargeType === 'on_qty'
            ? round(l.qty.times(r))
            : round(base.times(r).div(100));
    });
    // a tax-inclusive price must add back to exactly what was typed, so the paisa goes to the last included row
    if (l.included && netDiscount.isZero()) {
      const last = l.rows.map((r) => !!r.inclusive).lastIndexOf(true);
      const inside = net.plus(sum(amounts.filter((_, i) => l.rows[i]!.inclusive)));
      amounts[last] = amounts[last]!.plus(l.amount.minus(inside));
    }
    return { net, amounts, bases };
  });

  // a discount on the total shrinks every part in proportion, so the parts still add up
  const before = sum(taxed.flatMap((t) => [t.net, ...t.amounts]));
  const totalDiscount = input.discount?.on === 'total' ? documentDiscount(before) : new D(0);
  const parts = taxed.flatMap((t) => [t.net, ...t.amounts]);
  const off = split(totalDiscount, parts);
  let at = 0;
  const final = taxed.map((t) => ({
    net: t.net.minus(off[at++]!),
    amounts: t.amounts.map((a) => a.minus(off[at++]!)),
    bases: t.bases,
  }));

  const summary = new Map<string, { component: string; rate: string; base: Dec; amount: Dec }>();
  final.forEach((t, n) =>
    lines[n]!.rows.forEach((row, i) => {
      const key = `${row.component}:${row.rate}`;
      const found = summary.get(key) ?? {
        component: row.component,
        rate: row.rate,
        base: new D(0),
        amount: new D(0),
      };
      found.base = found.base.plus(t.bases[i]!);
      found.amount = found.amount.plus(t.amounts[i]!);
      summary.set(key, found);
    }),
  );

  const netTotal = sum(final.map((t) => t.net));
  const taxTotal = sum([...summary.values()].map((s) => s.amount));
  const grandTotal = netTotal.plus(taxTotal);
  const step = input.roundTo ? dec(input.roundTo) : undefined;
  const rounded = step
    ? grandTotal.div(step).toDecimalPlaces(0, Decimal.ROUND_HALF_UP).times(step)
    : grandTotal;
  const advance = round(dec(input.advance ?? '0'));

  return {
    lines: final.map((t, n) => ({
      amount: money(lines[n]!.amount),
      net: money(t.net),
      taxes: lines[n]!.rows.map((row, i) => ({
        component: row.component,
        rate: row.rate,
        amount: money(t.amounts[i]!),
      })),
    })),
    netTotal: money(netTotal),
    taxes: [...summary.values()].map((s) => ({
      component: s.component,
      rate: s.rate,
      base: money(s.base),
      amount: money(s.amount),
    })),
    taxTotal: money(taxTotal),
    discount: money(netDiscount.plus(totalDiscount)),
    grandTotal: money(grandTotal),
    rounding: money(rounded.minus(grandTotal)),
    roundedTotal: money(rounded),
    outstanding: money(rounded.minus(advance)),
  };
}
