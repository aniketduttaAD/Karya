import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { Money, Qty, Rate } from './index.js';

const inr = (v: string) => Money.of(v, 'INR');
const cents = fc.bigInt({ min: -(10n ** 15n), max: 10n ** 15n }).map((n) => {
  const s = (n < 0n ? -n : n).toString().padStart(3, '0');
  return `${n < 0n ? '-' : ''}${s.slice(0, -2)}.${s.slice(-2)}`;
});

describe('money', () => {
  it('rounds half-even by default and half-up on request', () => {
    expect(inr('2.345').toString()).toBe('2.34');
    expect(Money.of('2.345', 'INR', 2, 'half-up').toString()).toBe('2.35');
    expect(inr('100').times(Rate.of('0.18')).toString()).toBe('18.00');
  });
  it('refuses numbers in disguise and mixed currencies', () => {
    expect(() => inr('1e3')).toThrow();
    expect(() => inr('1').add(Money.of('1', 'USD'))).toThrow();
  });
  it('addition then subtraction returns the start', () => {
    fc.assert(fc.property(cents, cents, (a, b) => inr(a).add(inr(b)).subtract(inr(b)).equals(inr(a))));
  });
  it('allocated parts always sum to the whole', () => {
    const weights = fc
      .array(fc.nat(1000), { minLength: 1, maxLength: 20 })
      .filter((w) => w.some((x) => x > 0));
    fc.assert(
      fc.property(cents, weights, (total, w) => {
        const parts = inr(total).allocate(w.map((x) => Qty.of(String(x))));
        return parts.reduce((sum, p) => sum.add(p), inr('0')).equals(inr(total));
      }),
    );
  });
});
