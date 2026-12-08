import { Decimal } from 'decimal.js';
import { describe, expect, it } from 'vitest';
import { calculate, type TaxRow } from './index.js';

const gst = (half: string, inclusive = false): TaxRow[] => [
  { component: 'CGST', chargeType: 'on_net', rate: half, inclusive },
  { component: 'SGST', chargeType: 'on_net', rate: half, inclusive },
];
const inr = (input: Omit<Parameters<typeof calculate>[0], 'currency'>) =>
  calculate({ currency: 'INR', ...input });

describe('golden totals', () => {
  it('adds exclusive tax after a line discount', () => {
    const t = inr({ lines: [{ qty: '10', rate: '100', discountPct: '5', taxes: gst('9') }] });
    expect(t).toMatchObject({ netTotal: '950.00', taxTotal: '171.00', grandTotal: '1121.00' });
  });
  it('takes inclusive tax out and adds back to the typed price', () => {
    const t = inr({ lines: [{ qty: '1', rate: '100', taxes: gst('9', true) }] });
    expect(t.grandTotal).toBe('100.00');
    expect(t.netTotal).toBe('84.75');
    expect(t.taxes.map((x) => x.amount)).toEqual(['7.63', '7.62']);
  });
  it('keeps different item tax rates apart', () => {
    const t = inr({
      lines: [
        { qty: '1', rate: '1000', taxes: gst('9') },
        { qty: '1', rate: '1000', taxes: gst('2.5') },
      ],
    });
    expect(t.taxes.map((x) => [x.component, x.rate, x.amount])).toEqual([
      ['CGST', '9', '90.00'],
      ['SGST', '9', '90.00'],
      ['CGST', '2.5', '25.00'],
      ['SGST', '2.5', '25.00'],
    ]);
    expect(t.grandTotal).toBe('2230.00');
  });
  it('discounts before tax', () => {
    const t = inr({
      lines: [{ qty: '1', rate: '1000', taxes: gst('9') }],
      discount: { on: 'net', pct: '10' },
    });
    expect(t).toMatchObject({
      netTotal: '900.00',
      taxTotal: '162.00',
      discount: '100.00',
      grandTotal: '1062.00',
    });
  });
  it('discounts the grand total, spread over net and tax', () => {
    const t = inr({
      lines: [{ qty: '1', rate: '1000', taxes: gst('9') }],
      discount: { on: 'total', amount: '118' },
    });
    expect(t).toMatchObject({ netTotal: '900.00', taxTotal: '162.00', grandTotal: '1062.00' });
  });
  it('rounds the total and subtracts an advance', () => {
    const t = inr({ lines: [{ qty: '3', rate: '33.33', taxes: gst('9') }], roundTo: '1', advance: '50' });
    expect(t).toMatchObject({
      grandTotal: '117.99',
      rounding: '0.01',
      roundedTotal: '118.00',
      outstanding: '68.00',
    });
  });
  it('builds a fixed charge, a tax on it, and a tax on a tax', () => {
    const t = inr({
      lines: [
        {
          qty: '2',
          rate: '500',
          taxes: [
            { component: 'Freight', chargeType: 'actual', rate: '100' },
            { component: 'VAT', chargeType: 'on_previous_total', rate: '10', ref: 0 },
            { component: 'Cess', chargeType: 'on_previous_amount', rate: '1', ref: 1 },
            { component: 'Levy', chargeType: 'on_qty', rate: '3' },
          ],
        },
      ],
    });
    expect(t.taxes.map((x) => x.amount)).toEqual(['100.00', '110.00', '1.10', '6.00']);
    expect(t.grandTotal).toBe('1217.10');
  });
  it('refuses nonsense', () => {
    expect(() => inr({ lines: [{ qty: '-1', rate: '1' }] })).toThrow();
    expect(() => inr({ lines: [{ qty: '1', rate: '1' }], discount: { on: 'net', amount: '2' } })).toThrow();
    expect(() =>
      inr({
        lines: [
          { qty: '1', rate: '1', taxes: [{ component: 'x', chargeType: 'on_previous_total', rate: '1' }] },
        ],
      }),
    ).toThrow();
  });
});

describe('totals always add up', () => {
  // seeded, so a failure repeats
  let seed = 7;
  const random = (n: number) => (seed = (seed * 48271) % 2147483647) % n;
  const money = () => `${random(5000)}.${String(random(100)).padStart(2, '0')}`;

  it('parts equal the grand total, and an inclusive price is never changed', () => {
    for (let run = 0; run < 500; run++) {
      const inclusive = random(2) === 0;
      const lines = Array.from({ length: 1 + random(5) }, () => ({
        qty: `${1 + random(20)}`,
        rate: money(),
        taxes: gst(['0', '2.5', '6', '9', '14'][random(5)]!, inclusive),
      }));
      const discount =
        random(3) === 0
          ? { on: random(2) ? ('net' as const) : ('total' as const), pct: `${random(30)}` }
          : undefined;
      const t = inr({ lines, ...(discount ? { discount } : {}) });
      const add = (values: string[]) => values.reduce((a, v) => a.plus(v), new Decimal(0));
      expect(add([t.netTotal, ...t.taxes.map((x) => x.amount)]).toFixed(2)).toBe(t.grandTotal);
      expect(add(t.lines.flatMap((l) => [l.net, ...l.taxes.map((x) => x.amount)])).toFixed(2)).toBe(
        t.grandTotal,
      );
      if (inclusive && !discount) expect(add(t.lines.map((l) => l.amount)).toFixed(2)).toBe(t.grandTotal);
    }
  });
});
