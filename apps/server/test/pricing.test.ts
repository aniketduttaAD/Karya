import { fiscalYear } from '../src/modules/catalogue/domain/fiscal.js';
import { checkRows } from '../src/modules/catalogue/domain/import.js';
import { describe, expect, it } from 'vitest';
import { price, type Offer, type Price } from '../src/modules/catalogue/domain/pricing.js';

const ask = { itemId: 'i1', uom: 'Nos', qty: '10', date: '2026-04-10' };
const general: Price = { rate: '100', uom: 'Nos', partyId: null, validFrom: '2026-01-01', validTo: null };
const offer = (over: Partial<Offer>): Offer => ({
  name: 'A',
  priority: 0,
  stackable: false,
  conditions: {},
  benefit: { type: 'percent_off', value: '10' },
  couponCode: null,
  startsOn: '2026-01-01',
  endsOn: null,
  ...over,
});
const rate = (offers: Offer[], prices = [general], extra = {}) =>
  price({ ...ask, ...extra }, 'Retail', prices, offers).rate;

describe('price resolution', () => {
  it('prefers the party price, then the newest valid one', () => {
    const newer = { ...general, rate: '110', validFrom: '2026-04-01' };
    const future = { ...general, rate: '999', validFrom: '2026-05-01' };
    const agreed = { ...general, rate: '90', partyId: 'p1' };
    expect(rate([], [general, newer, future])).toBe('110');
    expect(rate([], [newer, agreed], { partyId: 'p1' })).toBe('90');
    expect(rate([], [agreed])).toBeNull();
  });
  it('applies offers only when their conditions hold', () => {
    expect(rate([offer({ conditions: { minQty: '11' } })])).toBe('100');
    expect(rate([offer({ conditions: { minAmount: '1000' } })])).toBe('90');
    expect(rate([offer({ conditions: { partyGroupIds: ['g'] } })])).toBe('100');
    expect(rate([offer({ couponCode: 'SAVE' })])).toBe('100');
    expect(rate([offer({ couponCode: 'SAVE' })], [general], { coupon: 'save' })).toBe('90');
    expect(rate([offer({ endsOn: '2026-04-09' })])).toBe('100');
  });
  it('stacks only what says it stacks, highest priority first', () => {
    const flat = offer({
      name: 'flat',
      benefit: { type: 'amount_off', value: '5' },
      stackable: true,
      priority: 2,
    });
    const pct = offer({ name: 'pct', stackable: true, priority: 1 });
    expect(rate([pct, flat])).toBe('85.5');
    expect(rate([offer({ priority: 5 }), flat])).toBe('90');
    expect(rate([flat, offer({ priority: 0 })])).toBe('95');
  });
  it('explains itself and never goes below zero', () => {
    const result = price(
      ask,
      'Retail',
      [general],
      [offer({ benefit: { type: 'amount_off', value: '500' } })],
    );
    expect(result.rate).toBe('0');
    expect(result.trace).toHaveLength(2);
  });
});

describe('fiscal year and import rows', () => {
  it('puts a date in the year that holds it', () => {
    expect(fiscalYear('2026-03-31', 4)).toEqual({
      label: '2025-26',
      startsOn: '2025-04-01',
      endsOn: '2026-03-31',
    });
    expect(fiscalYear('2026-01-01', 1)).toEqual({
      label: '2026',
      startsOn: '2026-01-01',
      endsOn: '2026-12-31',
    });
  });
  it('names bad and repeated rows by their line in the file', () => {
    const { good, errors } = checkRows([{ Code: 'a' }, { Code: ' a ' }, { Code: '' }], (r) =>
      r.code ? { value: { code: r.code } } : { problem: 'code: required' },
    );
    expect(good).toEqual([{ code: 'a' }]);
    expect(errors.map((e) => e.row)).toEqual([3, 4]);
  });
});
