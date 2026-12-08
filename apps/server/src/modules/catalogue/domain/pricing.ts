// "Why this price": pick the most specific price, then apply offers, and write down every step.
import { Decimal } from 'decimal.js';

export interface Price {
  rate: string;
  uom: string;
  partyId: string | null;
  validFrom: string;
  validTo: string | null;
}

export interface Offer {
  name: string;
  priority: number;
  stackable: boolean;
  conditions: { itemIds?: string[]; partyGroupIds?: string[]; minQty?: string; minAmount?: string };
  benefit: { type: 'percent_off' | 'amount_off' | 'special_rate'; value: string };
  couponCode: string | null;
  startsOn: string;
  endsOn: string | null;
}

export interface Ask {
  itemId: string;
  uom: string;
  qty: string;
  date: string;
  partyId?: string | undefined;
  partyGroupId?: string | undefined;
  coupon?: string | undefined;
}

export interface Priced {
  listRate: string | null;
  rate: string | null;
  trace: string[];
}

const within = (date: string, from: string, to: string | null) => date >= from && (!to || date <= to);

function applies(offer: Offer, ask: Ask, amount: Decimal): boolean {
  const c = offer.conditions;
  return (
    within(ask.date, offer.startsOn, offer.endsOn) &&
    (!offer.couponCode || offer.couponCode.toLowerCase() === ask.coupon?.toLowerCase()) &&
    (!c.itemIds?.length || c.itemIds.includes(ask.itemId)) &&
    (!c.partyGroupIds?.length || (!!ask.partyGroupId && c.partyGroupIds.includes(ask.partyGroupId))) &&
    (!c.minQty || new Decimal(ask.qty).gte(c.minQty)) &&
    (!c.minAmount || amount.gte(c.minAmount))
  );
}

export function price(ask: Ask, listName: string, prices: Price[], offers: Offer[]): Priced {
  const usable = prices
    .filter((p) => p.uom === ask.uom && within(ask.date, p.validFrom, p.validTo))
    .filter((p) => !p.partyId || p.partyId === ask.partyId)
    // a price agreed with this party beats the general one, then the newest start date
    .sort((a, b) => Number(!!b.partyId) - Number(!!a.partyId) || b.validFrom.localeCompare(a.validFrom));
  const chosen = usable[0];
  if (!chosen)
    return { listRate: null, rate: null, trace: [`No price for ${ask.uom} in "${listName}" on ${ask.date}`] };

  const list = new Decimal(chosen.rate);
  const trace = [
    `${chosen.partyId ? 'Price agreed with this party' : 'Price'} in "${listName}" from ${chosen.validFrom}: ${list.toFixed()}`,
  ];
  let rate = list;
  const amount = list.times(ask.qty);
  let stopped = false;
  for (const offer of [...offers].sort((a, b) => b.priority - a.priority || a.name.localeCompare(b.name))) {
    if (!applies(offer, ask, amount)) continue;
    // an offer that does not stack is used only if nothing was applied before it, and ends the list
    if (stopped || (!offer.stackable && !rate.equals(list))) continue;
    const value = new Decimal(offer.benefit.value);
    const next =
      offer.benefit.type === 'percent_off'
        ? rate.times(new Decimal(100).minus(value)).div(100)
        : offer.benefit.type === 'amount_off'
          ? rate.minus(value)
          : value;
    rate = Decimal.max(next, 0).toDecimalPlaces(9);
    trace.push(
      `Offer "${offer.name}": ${offer.benefit.type.replace('_', ' ')} ${value.toFixed()} gives ${rate.toFixed()}`,
    );
    if (!offer.stackable) stopped = true;
  }
  return { listRate: list.toFixed(), rate: rate.toFixed(), trace };
}
