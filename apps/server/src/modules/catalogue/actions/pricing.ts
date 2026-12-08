import {
  ById,
  Nothing,
  OfferInput,
  OfferList,
  Ok,
  PriceInput,
  PriceListInput,
  PriceLists,
  Quote,
  QuoteInput,
  TaxTemplateInput,
  TaxTemplateList,
} from '@erp/contracts';
import { calculate, type TaxRow } from '@erp/tax';
import { Decimal } from 'decimal.js';
import type { z } from 'zod';
import { defineAction, type HandlerContext } from '../../../kernel/actions.js';
import { Problem } from '../../../kernel/errors.js';
import { price, type Offer, type Price } from '../domain/pricing.js';
import { ai, must, noAi, taken, today } from './shared.js';

const rowsOf = `(select coalesce(json_agg(json_strip_nulls(json_build_object('component', l.component,
    'chargeType', l.charge_type, 'rate', trim_scale(l.rate)::text, 'inclusive', l.inclusive, 'ref', l.ref_seq))
    order by l.seq), '[]') from tax_template_line l where l.template_id = t.id)`;

async function taxRows(ctx: HandlerContext, codes: string[], date: string): Promise<Map<string, TaxRow[]>> {
  const { rows } = await ctx.tx.query<{ name: string; rows: TaxRow[] }>(
    `select distinct on (t.name) t.name, ${rowsOf} as rows from tax_template t
     where t.name = any($1) and t.side = 'selling' and t.valid_from <= $2 order by t.name, t.valid_from desc`,
    [codes, date],
  );
  return new Map(rows.map((r) => [r.name, r.rows]));
}

/** The selling price of some items on a day, why it is that, and the tax on it. */
async function quote(input: z.output<typeof QuoteInput>, ctx: HandlerContext) {
  const date = input.date ?? (await today(ctx));
  const itemIds = input.lines.map((l) => l.itemId);
  await must(ctx, 'item', ...itemIds);
  await must(ctx, 'party', input.partyId);
  await must(ctx, 'price_list', input.priceListId);

  const party = input.partyId
    ? (
        await ctx.tx.query<{ group_id: string | null; price_list_id: string | null }>(
          'select group_id, price_list_id from party where id = $1',
          [input.partyId],
        )
      ).rows[0]
    : undefined;
  const company = (
    await ctx.tx.query<{ list: string | null }>(
      "select settings->>'priceListId' as list from company order by name limit 1",
    )
  ).rows[0];
  const listId = input.priceListId ?? party?.price_list_id ?? company?.list;
  const list = (
    await ctx.tx.query<{ id: string; name: string; currency: string }>(
      `select id, name, currency from price_list where side = 'selling' and ($1::uuid is null or id = $1)
       order by name limit 1`,
      [listId ?? null],
    )
  ).rows[0];
  if (!list) throw new Problem(409, 'pricing/no-price-list', 'Add a price list first');

  const items = (
    await ctx.tx.query<{ id: string; name: string; uom: string; tax_code: string | null }>(
      'select id, name, stock_uom as uom, tax_code from item where id = any($1)',
      [itemIds],
    )
  ).rows;
  const prices = (
    await ctx.tx.query<Price & { itemId: string }>(
      `select item_id as "itemId", rate::text, uom, party_id as "partyId", valid_from::text as "validFrom",
         valid_to::text as "validTo" from item_price where price_list_id = $1 and item_id = any($2)`,
      [list.id, itemIds],
    )
  ).rows;
  const offers = (
    await ctx.tx.query<Offer>(
      `select name, priority, stackable, conditions, benefit, coupon_code as "couponCode",
         starts_on::text as "startsOn", ends_on::text as "endsOn" from offer
       where active and (max_uses is null or used < max_uses)`,
    )
  ).rows;
  const taxes = await taxRows(
    ctx,
    items.flatMap((i) => (i.tax_code ? [i.tax_code] : [])),
    date,
  );

  const lines = input.lines.map((l) => {
    const item = items.find((i) => i.id === l.itemId)!;
    const priced = price(
      {
        ...l,
        uom: item.uom,
        date,
        partyId: input.partyId,
        partyGroupId: party?.group_id ?? undefined,
        coupon: input.coupon,
      },
      list.name,
      prices.filter((p) => p.itemId === l.itemId),
      offers,
    );
    return { item, qty: l.qty, ...priced };
  });
  const totals = calculate({
    currency: list.currency,
    lines: lines.map((l) => ({
      qty: l.qty,
      rate: l.rate ?? '0',
      taxes: (l.item.tax_code ? taxes.get(l.item.tax_code) : undefined) ?? [],
    })),
  });
  return {
    currency: list.currency,
    lines: lines.map((l) => ({
      itemId: l.item.id,
      name: l.item.name,
      qty: l.qty,
      rate: l.rate,
      trace: l.trace,
    })),
    netTotal: totals.netTotal,
    taxes: totals.taxes,
    grandTotal: totals.grandTotal,
  };
}

export const pricingActions = [
  defineAction({
    name: 'pricing.list.list',
    title: 'List price lists',
    description: 'Selling price lists and their currency.',
    input: Nothing,
    output: PriceLists,
    permission: 'pricing.price.read',
    risk: 'read',
    idempotent: false,
    ai,
    http: { method: 'GET', path: '/api/v1/pricing/lists' },
    handler: async (_, ctx) => ({
      items: (await ctx.tx.query('select id, name, currency from price_list order by name')).rows,
    }),
  }),
  defineAction({
    name: 'pricing.list.save',
    title: 'Add a price list',
    description: 'Adds a selling price list.',
    input: PriceListInput,
    output: ById,
    permission: 'pricing.price.manage',
    risk: 'draft',
    idempotent: false,
    ai: noAi,
    http: { method: 'POST', path: '/api/v1/pricing/lists' },
    handler: async ({ name, currency }, ctx) => {
      const { rows } = await ctx.tx
        .query<{ id: string }>(
          "insert into price_list (tenant_id, name, currency, side) values ($1,$2,$3,'selling') returning id",
          [ctx.tenantId, name, currency],
        )
        .catch((e) => taken(e, 'This price list already exists'));
      ctx.record('price_list', rows[0]!.id, { name: { old: null, new: name } });
      return { id: rows[0]!.id };
    },
  }),
  defineAction({
    name: 'pricing.price.set',
    title: 'Set a price',
    description: 'Sets the price of an item in a price list from a date, optionally for one party only.',
    input: PriceInput,
    output: Ok,
    permission: 'pricing.price.manage',
    risk: 'commit',
    idempotent: false,
    ai: noAi,
    http: { method: 'POST', path: '/api/v1/pricing/prices' },
    handler: async (p, ctx) => {
      await must(ctx, 'item', p.itemId);
      await must(ctx, 'price_list', p.priceListId);
      await must(ctx, 'party', p.partyId);
      const from = p.validFrom ?? (await today(ctx));
      const uom =
        p.uom ??
        (await ctx.tx.query<{ stock_uom: string }>('select stock_uom from item where id = $1', [p.itemId]))
          .rows[0]!.stock_uom;
      const key = [p.priceListId, p.itemId, uom, p.partyId ?? null, from];
      const before = await ctx.tx.query<{ id: string; rate: string }>(
        `select id, rate::text from item_price where price_list_id=$1 and item_id=$2 and uom=$3
           and party_id is not distinct from $4 and valid_from=$5 for update`,
        key,
      );
      const old = before.rows[0];
      if (old) await ctx.tx.query('update item_price set rate=$2 where id=$1', [old.id, p.rate]);
      else
        await ctx.tx.query(
          `insert into item_price (price_list_id, item_id, uom, party_id, valid_from, rate, tenant_id)
           values ($1,$2,$3,$4,$5,$6,$7)`,
          [...key, p.rate, ctx.tenantId],
        );
      ctx.record('item', p.itemId, { price: { old: old?.rate ?? null, new: p.rate } });
      return { ok: true as const };
    },
  }),
  defineAction({
    name: 'pricing.offer.list',
    title: 'List offers',
    description: 'Offers and when they run.',
    input: Nothing,
    output: OfferList,
    permission: 'pricing.price.read',
    risk: 'read',
    idempotent: false,
    ai,
    http: { method: 'GET', path: '/api/v1/pricing/offers' },
    handler: async (_, ctx) => ({
      items: (
        await ctx.tx.query(
          `select id, name, benefit->>'type' as benefit, benefit->>'value' as value, conditions->>'minQty' as "minQty",
             starts_on::text as "startsOn", ends_on::text as "endsOn", active from offer order by name`,
        )
      ).rows,
    }),
  }),
  defineAction({
    name: 'pricing.offer.save',
    title: 'Add an offer',
    description: 'Adds a discount offer with its conditions.',
    input: OfferInput,
    output: ById,
    permission: 'pricing.price.manage',
    risk: 'commit',
    idempotent: false,
    ai: noAi,
    http: { method: 'POST', path: '/api/v1/pricing/offers' },
    handler: async (o, ctx) => {
      await must(ctx, 'item', ...o.itemIds);
      await must(ctx, 'category', ...o.partyGroupIds);
      if (o.benefit === 'percent_off' && new Decimal(o.value).gt(100))
        throw new Problem(422, 'input/invalid', 'A percentage cannot be more than 100');
      const conditions = {
        itemIds: o.itemIds,
        partyGroupIds: o.partyGroupIds,
        minQty: o.minQty,
        minAmount: o.minAmount,
      };
      const { rows } = await ctx.tx
        .query<{ id: string }>(
          `insert into offer (tenant_id, name, priority, stackable, conditions, benefit, coupon_code, starts_on, ends_on)
           values ($1,$2,$3,$4,$5,$6,$7,$8,$9) returning id`,
          [
            ctx.tenantId,
            o.name,
            o.priority,
            o.stackable,
            JSON.stringify(conditions),
            JSON.stringify({ type: o.benefit, value: o.value }),
            o.couponCode ?? null,
            o.startsOn,
            o.endsOn ?? null,
          ],
        )
        .catch((e) => taken(e, 'This coupon code is already used'));
      ctx.record('offer', rows[0]!.id, { name: { old: null, new: o.name } });
      return { id: rows[0]!.id };
    },
  }),
  defineAction({
    name: 'pricing.quote.get',
    title: 'Why this price',
    description:
      'Works out the selling price, discounts and tax for items, and lists each step that led there. Use it for any question about a price or total; never calculate yourself.',
    input: QuoteInput,
    output: Quote,
    permission: 'pricing.price.read',
    risk: 'read',
    idempotent: false,
    ai,
    http: { method: 'POST', path: '/api/v1/pricing/quote' },
    handler: quote,
  }),
  defineAction({
    name: 'tax.template.list',
    title: 'List tax settings',
    description:
      'Tax templates by name with their rows and start date. An item uses one through its tax code.',
    input: Nothing,
    output: TaxTemplateList,
    permission: 'tax.template.read',
    risk: 'read',
    idempotent: false,
    ai,
    http: { method: 'GET', path: '/api/v1/tax/templates' },
    handler: async (_, ctx) => ({
      items: (
        await ctx.tx.query(
          `select t.id, t.name, t.valid_from::text as "validFrom", ${rowsOf} as rows from tax_template t
           order by t.name, t.valid_from desc`,
        )
      ).rows,
    }),
  }),
  defineAction({
    name: 'tax.template.save',
    title: 'Add tax settings',
    description: 'Adds a tax template from a date. Older documents keep the older rates.',
    input: TaxTemplateInput,
    output: ById,
    permission: 'tax.template.manage',
    risk: 'restricted',
    idempotent: false,
    ai: noAi,
    http: { method: 'POST', path: '/api/v1/tax/templates' },
    handler: async ({ name, rows, validFrom }, ctx) => {
      try {
        // the engine's own checks, so a template that cannot be calculated is never saved
        calculate({ currency: 'XXX', lines: [{ qty: '1', rate: '1000000', taxes: rows as TaxRow[] }] });
      } catch (error) {
        throw new Problem(422, 'input/invalid', (error as Error).message);
      }
      const from = validFrom ?? (await today(ctx));
      const { rows: made } = await ctx.tx
        .query<{ id: string }>(
          "insert into tax_template (tenant_id, name, side, valid_from) values ($1,$2,'selling',$3) returning id",
          [ctx.tenantId, name, from],
        )
        .catch((e) => taken(e, 'These tax settings already exist from that date'));
      const id = made[0]!.id;
      for (const [seq, row] of rows.entries()) {
        await ctx.tx.query(
          `insert into tax_template_line (tenant_id, template_id, seq, component, charge_type, rate, inclusive, ref_seq)
           values ($1,$2,$3,$4,$5,$6,$7,$8)`,
          [ctx.tenantId, id, seq, row.component, row.chargeType, row.rate, row.inclusive, row.ref ?? null],
        );
      }
      ctx.record('tax_template', id, { name: { old: null, new: name } });
      return { id };
    },
  }),
];
