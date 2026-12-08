import {
  ById,
  CompanyInput,
  CompanyList,
  GroupInput,
  GroupList,
  ItemInput,
  ItemList,
  ListSearch,
  Nothing,
  PartyInput,
  PartyList,
  PartySearch,
  TermInput,
  TermList,
} from '@erp/contracts';
import { defineAction, type HandlerContext } from '../../../kernel/actions.js';
import { Problem } from '../../../kernel/errors.js';
import { fiscalYear } from '../domain/fiscal.js';
import { ai, must, noAi, taken, today } from './shared.js';

const SERIES = { quotation: 'QT-', sales_order: 'SO-', sales_invoice: 'SI-', purchase_order: 'PO-' };

const partyColumns = `id, code, name, is_customer as "isCustomer", is_supplier as "isSupplier", email, phone,
  tax_id as "taxId", group_id as "groupId", price_list_id as "priceListId",
  payment_term_id as "paymentTermId"`;
const itemColumns = `id, code, name, kind, stock_uom as uom, tax_code as "taxCode", group_id as "groupId", barcodes,
  parent_id as "parentId", attributes`;

/** An exact code or barcode wins; then close spellings, so "Sharma Tradrs" still finds Sharma Traders. */
const matches = (exact: string) =>
  `($1 = '' or name ilike '%' || $1 || '%' or code ilike $1 || '%' or word_similarity($1, name) > 0.35 or ${exact})
   order by (${exact}) desc, case when $1 = '' then 0 else word_similarity($1, name) end desc, name limit $2`;

const nextCode = async (ctx: HandlerContext) => {
  // one at a time per business, so two people cannot get the same code
  await ctx.tx.query('select pg_advisory_xact_lock(hashtextextended($1, 0))', [`party-code:${ctx.tenantId}`]);
  const { rows } = await ctx.tx.query<{ n: number }>(
    "select coalesce(max(substring(code from '^P-([0-9]{1,9})$')::int), 0) + 1 as n from party",
  );
  return `P-${String(rows[0]!.n).padStart(5, '0')}`;
};

export const masterActions = [
  defineAction({
    name: 'org.company.list',
    title: 'List companies',
    description: 'Companies of this business with currency and current fiscal year.',
    input: Nothing,
    output: CompanyList,
    permission: 'org.company.read',
    risk: 'read',
    idempotent: false,
    ai,
    http: { method: 'GET', path: '/api/v1/org/companies' },
    handler: async (_, ctx) => {
      const { rows } = await ctx.tx.query(
        `select id, name, country, currency, tax_id as "taxId", (settings->>'priceListId')::uuid as "priceListId",
           (select label from fiscal_year f where f.company_id = c.id order by starts_on desc limit 1) as "fiscalYear"
         from company c order by name`,
      );
      return { items: rows };
    },
  }),
  defineAction({
    name: 'org.company.save',
    title: 'Save a company',
    description: 'Creates a company with its fiscal year and document numbering, or changes its details.',
    input: CompanyInput,
    output: ById,
    permission: 'org.company.manage',
    risk: 'restricted',
    idempotent: false,
    ai: noAi,
    http: { method: 'POST', path: '/api/v1/org/companies' },
    handler: async (c, ctx) => {
      await must(ctx, 'company', c.id);
      await must(ctx, 'price_list', c.priceListId);
      const settings = JSON.stringify(c.priceListId ? { priceListId: c.priceListId } : {});
      const fields = [c.name, c.country, c.currency, c.taxId ?? null, settings];
      const saved = await ctx.tx
        .query<{ id: string }>(
          c.id
            ? `update company set name=$1, country=$2, currency=$3, tax_id=$4, settings = settings || $5
                 where id=$6 returning id`
            : `insert into company (name, country, currency, tax_id, settings, tenant_id)
                 values ($1,$2,$3,$4,$5,$6) returning id`,
          [...fields, c.id ?? ctx.tenantId],
        )
        .catch((e) => taken(e, 'A company with this name already exists'));
      const id = saved.rows[0]!.id;
      if (!c.id) {
        const year = fiscalYear(await today(ctx), c.fiscalStartMonth);
        await ctx.tx.query(
          'insert into fiscal_year (tenant_id, company_id, label, starts_on, ends_on) values ($1,$2,$3,$4,$5)',
          [ctx.tenantId, id, year.label, year.startsOn, year.endsOn],
        );
        for (const [key, prefix] of Object.entries(SERIES)) {
          await ctx.tx.query(
            'insert into number_series (tenant_id, company_id, key, fiscal_label, prefix) values ($1,$2,$3,$4,$5)',
            [ctx.tenantId, id, key, year.label, `${prefix}${year.label}-`],
          );
        }
      }
      ctx.record('company', id, { name: { old: null, new: c.name } });
      return { id };
    },
  }),
  defineAction({
    name: 'party.group.list',
    title: 'List groups',
    description: 'Customer groups and item groups.',
    input: Nothing,
    output: GroupList,
    permission: 'party.record.read',
    risk: 'read',
    idempotent: false,
    ai,
    http: { method: 'GET', path: '/api/v1/party/groups' },
    handler: async (_, ctx) => ({
      items: (await ctx.tx.query('select id, kind, name from category order by kind, name')).rows,
    }),
  }),
  defineAction({
    name: 'party.group.save',
    title: 'Add a group',
    description: 'Adds a customer group or item group.',
    input: GroupInput,
    output: ById,
    permission: 'party.record.manage',
    risk: 'draft',
    idempotent: false,
    ai: noAi,
    http: { method: 'POST', path: '/api/v1/party/groups' },
    handler: async ({ kind, name }, ctx) => {
      const { rows } = await ctx.tx
        .query<{ id: string }>(
          'insert into category (tenant_id, kind, name, path) values ($1,$2,$3,$3) returning id',
          [ctx.tenantId, kind, name],
        )
        .catch((e) => taken(e, 'This group already exists'));
      ctx.record('category', rows[0]!.id, { name: { old: null, new: name } });
      return { id: rows[0]!.id };
    },
  }),
  defineAction({
    name: 'party.record.list',
    title: 'Search customers and suppliers',
    description:
      'Finds customers and suppliers by name or code, forgiving spelling. If more than one could be meant, ask the user which; never guess.',
    input: PartySearch,
    output: PartyList,
    permission: 'party.record.read',
    risk: 'read',
    idempotent: false,
    ai,
    http: { method: 'GET', path: '/api/v1/party/records' },
    handler: async ({ search, limit, kind }, ctx) => {
      const only = kind === 'customer' ? 'is_customer and' : kind === 'supplier' ? 'is_supplier and' : '';
      const { rows } = await ctx.tx.query(
        `select ${partyColumns} from party where not disabled and ${only} ${matches('lower(code) = lower($1)')}`,
        [search, limit],
      );
      return { items: rows };
    },
  }),
  defineAction({
    name: 'party.record.save',
    title: 'Save a customer or supplier',
    description:
      'Creates a customer or supplier, or changes one when id is given. Search first to avoid duplicates.',
    input: PartyInput,
    output: ById,
    permission: 'party.record.manage',
    risk: 'commit',
    idempotent: false,
    ai,
    http: { method: 'POST', path: '/api/v1/party/records' },
    handler: async (p, ctx) => {
      await must(ctx, 'party', p.id);
      await must(ctx, 'category', p.groupId);
      await must(ctx, 'price_list', p.priceListId);
      await must(ctx, 'payment_term', p.paymentTermId);
      const code = p.code ?? (p.id ? null : await nextCode(ctx));
      const values = [
        p.name,
        p.isCustomer,
        p.isSupplier,
        p.email || null,
        p.phone || null,
        p.taxId || null,
        p.groupId ?? null,
        p.priceListId ?? null,
        code,
        p.paymentTermId ?? null,
        p.id ?? ctx.tenantId,
      ];
      const saved = await ctx.tx
        .query<{ id: string }>(
          p.id
            ? `update party set name=$1, is_customer=$2, is_supplier=$3, email=$4, phone=$5, tax_id=$6, group_id=$7,
                 price_list_id=$8, code=coalesce($9, code), payment_term_id=$10
                 where id=$11 returning id`
            : `insert into party (name, is_customer, is_supplier, email, phone, tax_id, group_id, price_list_id, code, payment_term_id, tenant_id)
                 values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11) returning id`,
          values,
        )
        .catch((e) => taken(e, 'This code is already used'));
      ctx.record('party', saved.rows[0]!.id, { name: { old: null, new: p.name } });
      return { id: saved.rows[0]!.id };
    },
  }),
  defineAction({
    name: 'item.record.list',
    title: 'Search items',
    description:
      'Finds items by name, code or barcode, forgiving spelling. If more than one could be meant, ask.',
    input: ListSearch,
    output: ItemList,
    permission: 'item.record.read',
    risk: 'read',
    idempotent: false,
    ai,
    http: { method: 'GET', path: '/api/v1/item/records' },
    handler: async ({ search, limit }, ctx) => {
      const { rows } = await ctx.tx.query(
        `select ${itemColumns} from item where not disabled and ${matches('(lower(code) = lower($1) or $1 = any(barcodes))')}`,
        [search, limit],
      );
      return { items: rows };
    },
  }),
  defineAction({
    name: 'item.record.save',
    title: 'Save an item',
    description:
      'Creates an item or variant, or changes one when id is given. taxCode is the name of a tax template.',
    input: ItemInput,
    output: ById,
    permission: 'item.record.manage',
    risk: 'commit',
    idempotent: false,
    ai,
    http: { method: 'POST', path: '/api/v1/item/records' },
    handler: async (i, ctx) => {
      await must(ctx, 'item', i.id, i.parentId);
      await must(ctx, 'category', i.groupId);
      if (i.id && i.id === i.parentId)
        throw new Problem(422, 'input/invalid', 'An item cannot be its own variant');
      if (i.barcodes.length) {
        const used = await ctx.tx.query(
          'select 1 from item where barcodes && $1 and id is distinct from $2',
          [i.barcodes, i.id ?? null],
        );
        if (used.rowCount) throw new Problem(409, 'catalogue/exists', 'A barcode is already on another item');
      }
      const values = [
        i.code,
        i.name,
        i.kind,
        i.uom,
        i.taxCode || null,
        i.groupId ?? null,
        i.barcodes,
        i.parentId ?? null,
        JSON.stringify(i.attributes),
        i.id ?? ctx.tenantId,
      ];
      const saved = await ctx.tx
        .query<{ id: string }>(
          i.id
            ? `update item set code=$1, name=$2, kind=$3, stock_uom=$4, tax_code=$5, group_id=$6, barcodes=$7,
                 parent_id=$8, attributes=$9 where id=$10 returning id`
            : `insert into item (code, name, kind, stock_uom, tax_code, group_id, barcodes, parent_id, attributes, tenant_id)
                 values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10) returning id`,
          values,
        )
        .catch((e) => taken(e, 'This code is already used'));
      ctx.record('item', saved.rows[0]!.id, { name: { old: null, new: i.name } });
      return { id: saved.rows[0]!.id };
    },
  }),
  defineAction({
    name: 'org.term.list',
    title: 'List payment terms',
    description: 'Payment terms and how many days each allows.',
    input: Nothing,
    output: TermList,
    permission: 'org.company.read',
    risk: 'read',
    idempotent: false,
    ai,
    http: { method: 'GET', path: '/api/v1/org/terms' },
    handler: async (_, ctx) => ({
      items: (
        await ctx.tx.query('select id, name, due_days as "dueDays" from payment_term order by due_days')
      ).rows,
    }),
  }),
  defineAction({
    name: 'org.term.save',
    title: 'Add a payment term',
    description: 'Adds a payment term such as "30 days".',
    input: TermInput,
    output: ById,
    permission: 'org.company.manage',
    risk: 'draft',
    idempotent: false,
    ai: noAi,
    http: { method: 'POST', path: '/api/v1/org/terms' },
    handler: async ({ name, dueDays }, ctx) => {
      const { rows } = await ctx.tx
        .query<{ id: string }>(
          'insert into payment_term (tenant_id, name, due_days) values ($1,$2,$3) returning id',
          [ctx.tenantId, name, dueDays],
        )
        .catch((e) => taken(e, 'This term already exists'));
      ctx.record('payment_term', rows[0]!.id, { name: { old: null, new: name } });
      return { id: rows[0]!.id };
    },
  }),
];
