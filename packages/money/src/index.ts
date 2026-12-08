import { Decimal } from 'decimal.js';

const D = Decimal.clone({ precision: 40, rounding: Decimal.ROUND_HALF_EVEN });
type Dec = InstanceType<typeof D>;
export type Rounding = 'half-even' | 'half-up';
const MODE = { 'half-even': Decimal.ROUND_HALF_EVEN, 'half-up': Decimal.ROUND_HALF_UP } as const;

// Strings only: a JavaScript number has already lost precision before we see it.
function parse(value: string): Dec {
  if (!/^-?\d+(\.\d+)?$/.test(value)) throw new Error(`Not a decimal string: ${value}`);
  return new D(value);
}

export class Rate {
  private constructor(readonly value: Dec) {}
  static of(value: string): Rate {
    return new Rate(parse(value));
  }
  toString(): string {
    return this.value.toFixed();
  }
}

export class Qty {
  private constructor(readonly value: Dec) {}
  static of(value: string): Qty {
    return new Qty(parse(value));
  }
  toString(): string {
    return this.value.toFixed();
  }
}

export class Money {
  private constructor(
    private readonly value: Dec,
    readonly currency: string,
    readonly precision: number,
  ) {}

  static of(value: string, currency: string, precision = 2, rounding: Rounding = 'half-even'): Money {
    return new Money(parse(value).toDecimalPlaces(precision, MODE[rounding]), currency, precision);
  }

  private make(value: Dec, rounding: Rounding = 'half-even'): Money {
    return new Money(value.toDecimalPlaces(this.precision, MODE[rounding]), this.currency, this.precision);
  }

  private same(other: Money): Dec {
    if (other.currency !== this.currency)
      throw new Error(`Currency mismatch: ${this.currency} and ${other.currency}`);
    return other.value;
  }

  add(other: Money): Money {
    return this.make(this.value.plus(this.same(other)));
  }
  subtract(other: Money): Money {
    return this.make(this.value.minus(this.same(other)));
  }
  times(factor: Qty | Rate, rounding?: Rounding): Money {
    return this.make(this.value.times(factor.value), rounding);
  }
  equals(other: Money): boolean {
    return this.value.equals(this.same(other));
  }

  /** Splits by weight using largest remainder, so the parts always sum to the whole. */
  allocate(weights: readonly Qty[]): Money[] {
    const total = weights.reduce((sum, w) => sum.plus(w.value), new D(0));
    if (weights.some((w) => w.value.isNegative()) || total.isZero()) {
      throw new Error('Weights must be non-negative and not all zero');
    }
    const scale = new D(10).pow(this.precision);
    const units = this.value.abs().times(scale);
    const shares = weights.map((w, index) => {
      const exact = units.times(w.value).dividedBy(total);
      return { index, floor: exact.floor(), remainder: exact.minus(exact.floor()) };
    });
    let left = units.minus(shares.reduce((sum, s) => sum.plus(s.floor), new D(0))).toNumber();
    for (const share of [...shares].sort(
      (a, b) => b.remainder.comparedTo(a.remainder) || a.index - b.index,
    )) {
      if (left-- <= 0) break;
      share.floor = share.floor.plus(1);
    }
    const sign = this.value.isNegative() ? -1 : 1;
    return shares.map((s) => this.make(s.floor.dividedBy(scale).times(sign)));
  }

  toString(): string {
    return this.value.toFixed(this.precision);
  }
}
