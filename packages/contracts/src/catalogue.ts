import { z } from 'zod';

const Id = z.uuid();
const Name = z.string().trim().min(1).max(160);
const Code = z.string().trim().min(1).max(60);
/** Money, rate and quantity travel as strings, never as JavaScript numbers. */
const Decimal = z.string().regex(/^\d{1,12}(\.\d{1,6})?$/, 'Enter a number');
const Day = z.iso.date();

export const ListSearch = z.object({
  search: z.string().trim().max(100).default(''),
  limit: z.coerce.number().int().min(1).max(100).default(50),
});

export const CompanyInput = z.object({
  id: Id.optional(),
  name: Name,
  country: z.string().length(2).toUpperCase(),
  currency: z.string().length(3).toUpperCase(),
  taxId: z.string().max(40).optional(),
  fiscalStartMonth: z.coerce.number().int().min(1).max(12).default(4),
  priceListId: Id.optional(),
});
export const CompanyList = z.object({
  items: z.array(
    z.object({
      id: Id,
      name: z.string(),
      country: z.string(),
      currency: z.string(),
      taxId: z.string().nullable(),
      priceListId: Id.nullable(),
      fiscalYear: z.string().nullable(),
    }),
  ),
});

export const GroupInput = z.object({ kind: z.enum(['customer', 'item']), name: Name });
export const GroupList = z.object({
  items: z.array(z.object({ id: Id, kind: z.string(), name: z.string() })),
});

export const PartyInput = z.object({
  id: Id.optional(),
  code: Code.optional(),
  name: Name,
  isCustomer: z.boolean().default(true),
  isSupplier: z.boolean().default(false),
  email: z.union([z.email().max(200), z.literal('')]).optional(),
  phone: z.string().max(30).optional(),
  taxId: z.string().max(40).optional(),
  groupId: Id.optional(),
  priceListId: Id.optional(),
  paymentTermId: Id.optional(),
});
export const PartySearch = ListSearch.extend({
  kind: z.enum(['customer', 'supplier', 'any']).default('any'),
});
export const PartyList = z.object({
  items: z.array(
    z.object({
      id: Id,
      code: z.string(),
      name: z.string(),
      isCustomer: z.boolean(),
      isSupplier: z.boolean(),
      email: z.string().nullable(),
      phone: z.string().nullable(),
      taxId: z.string().nullable(),
      groupId: Id.nullable(),
      priceListId: Id.nullable(),
      paymentTermId: Id.nullable(),
    }),
  ),
});

export const ItemInput = z.object({
  id: Id.optional(),
  code: Code,
  name: Name,
  kind: z.enum(['goods', 'service']).default('goods'),
  uom: z.string().trim().min(1).max(20).default('Nos'),
  taxCode: z.string().max(60).optional(),
  groupId: Id.optional(),
  barcodes: z.array(z.string().trim().min(1).max(60)).max(20).default([]),
  /** Set on a variant, with attributes such as { size: "L" }. */
  parentId: Id.optional(),
  attributes: z.record(z.string().max(40), z.string().max(60)).default({}),
});
export const ItemList = z.object({
  items: z.array(
    z.object({
      id: Id,
      code: z.string(),
      name: z.string(),
      kind: z.string(),
      uom: z.string(),
      taxCode: z.string().nullable(),
      groupId: Id.nullable(),
      barcodes: z.array(z.string()),
      parentId: Id.nullable(),
      attributes: z.record(z.string(), z.string()),
    }),
  ),
});

export const PriceListInput = z.object({ name: Name, currency: z.string().length(3).toUpperCase() });
export const PriceLists = z.object({
  items: z.array(z.object({ id: Id, name: z.string(), currency: z.string() })),
});
export const PriceInput = z.object({
  priceListId: Id,
  itemId: Id,
  uom: z.string().max(20).optional(),
  rate: Decimal,
  partyId: Id.optional(),
  validFrom: Day.optional(),
});

export const OfferInput = z.object({
  name: Name,
  priority: z.coerce.number().int().min(0).max(1000).default(0),
  stackable: z.boolean().default(false),
  itemIds: z.array(Id).max(500).default([]),
  partyGroupIds: z.array(Id).max(100).default([]),
  minQty: Decimal.optional(),
  minAmount: Decimal.optional(),
  benefit: z.enum(['percent_off', 'amount_off', 'special_rate']),
  value: Decimal,
  couponCode: z.string().trim().min(2).max(40).optional(),
  startsOn: Day,
  endsOn: Day.optional(),
});
export const OfferList = z.object({
  items: z.array(
    z.object({
      id: Id,
      name: z.string(),
      benefit: z.string(),
      value: z.string(),
      minQty: z.string().nullable(),
      startsOn: z.string(),
      endsOn: z.string().nullable(),
      active: z.boolean(),
    }),
  ),
});

export const TaxRowInput = z.object({
  component: z.string().trim().min(1).max(40),
  chargeType: z
    .enum(['actual', 'on_net', 'on_previous_amount', 'on_previous_total', 'on_qty'])
    .default('on_net'),
  rate: Decimal,
  inclusive: z.boolean().default(false),
  ref: z.number().int().min(0).max(20).optional(),
});
export const TaxTemplateInput = z.object({
  name: Code,
  rows: z.array(TaxRowInput).max(10),
  validFrom: Day.optional(),
});
export const TaxTemplateList = z.object({
  items: z.array(z.object({ id: Id, name: z.string(), validFrom: z.string(), rows: z.array(TaxRowInput) })),
});

export const TermInput = z.object({ name: Name, dueDays: z.coerce.number().int().min(0).max(3650) });
export const TermList = z.object({
  items: z.array(z.object({ id: Id, name: z.string(), dueDays: z.number() })),
});

export const QuoteInput = z.object({
  lines: z
    .array(z.object({ itemId: Id, qty: Decimal }))
    .min(1)
    .max(100),
  partyId: Id.optional(),
  priceListId: Id.optional(),
  coupon: z.string().max(40).optional(),
  date: Day.optional(),
});
export const Quote = z.object({
  currency: z.string(),
  lines: z.array(
    z.object({
      itemId: Id,
      name: z.string(),
      qty: z.string(),
      rate: z.string().nullable(),
      trace: z.array(z.string()),
    }),
  ),
  netTotal: z.string(),
  taxes: z.array(z.object({ component: z.string(), rate: z.string(), base: z.string(), amount: z.string() })),
  grandTotal: z.string(),
});

export const ImportInput = z.object({
  rows: z
    .array(z.record(z.string(), z.string().max(500)))
    .min(1)
    .max(2000),
  dryRun: z.boolean().default(true),
});
export const ImportResult = z.object({
  created: z.number(),
  updated: z.number(),
  errors: z.array(z.object({ row: z.number(), message: z.string() })),
});

export type CompanyList = z.infer<typeof CompanyList>;
export type GroupList = z.infer<typeof GroupList>;
export type ImportResult = z.infer<typeof ImportResult>;
export type ItemList = z.infer<typeof ItemList>;
export type OfferList = z.infer<typeof OfferList>;
export type PartyList = z.infer<typeof PartyList>;
export type PriceLists = z.infer<typeof PriceLists>;
export type Quote = z.infer<typeof Quote>;
export type TaxTemplateList = z.infer<typeof TaxTemplateList>;
export type TermList = z.infer<typeof TermList>;
