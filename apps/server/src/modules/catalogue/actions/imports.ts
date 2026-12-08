import { ImportInput, ImportResult, ItemInput, PartyInput } from '@erp/contracts';
import type { z } from 'zod';
import { defineAction, type HandlerContext } from '../../../kernel/actions.js';
import { checkRows } from '../domain/import.js';
import { ai } from './shared.js';

const parseWith =
  <S extends z.ZodType>(schema: S, shape: (row: Record<string, string>) => object) =>
  (row: Record<string, string>) => {
    const parsed = schema.safeParse(shape(row));
    return parsed.success
      ? { value: parsed.data as z.output<S> }
      : { problem: parsed.error.issues.map((i) => `${i.path.join('.')}: ${i.message}`).join('; ') };
  };

const itemRow = parseWith(ItemInput, (r) => ({
  code: r.code,
  name: r.name,
  kind: r.kind?.toLowerCase() || undefined,
  uom: r.unit || r.uom || undefined,
  taxCode: r.tax || r.taxcode || undefined,
  barcodes: r.barcode ? [r.barcode] : [],
}));
const partyRow = parseWith(PartyInput, (r) => ({
  code: r.code,
  name: r.name,
  isCustomer: r.type?.toLowerCase() !== 'supplier',
  isSupplier: ['supplier', 'both'].includes(r.type?.toLowerCase() ?? ''),
  email: r.email || undefined,
  phone: r.phone || undefined,
  taxId: r.taxid || undefined,
}));

/** Columns the file actually has; a change leaves every other column as it was. */
const present = (rows: Record<string, string>[], headers: Record<string, string>) => {
  const seen = new Set(Object.keys(rows[0]!).map((k) => k.trim().toLowerCase()));
  return Object.entries(headers).flatMap(([header, column]) => (seen.has(header) ? [column] : []));
};

/** One statement per batch; the code decides whether a row is new or a change. */
async function upsert(
  ctx: HandlerContext,
  table: 'item' | 'party',
  columns: string[],
  changes: string[],
  records: object[],
) {
  if (!records.length) return { created: 0, updated: 0 };
  // an empty cell never erases what is already there
  const keep = (c: string) =>
    c === 'barcodes'
      ? `case when excluded.${c} = '{}' then ${table}.${c} else excluded.${c} end`
      : `coalesce(excluded.${c}, ${table}.${c})`;
  const { rows } = await ctx.tx.query<{ inserted: boolean }>(
    `insert into ${table} (tenant_id, code, ${columns.join(', ')})
     select $1, r.code, ${columns.map((c) => `r.${c}`).join(', ')} from jsonb_populate_recordset(null::${table}, $2) r
     on conflict (tenant_id, code) do update set ${['name', ...changes].map((c) => `${c} = ${keep(c)}`).join(', ')}
     returning (xmax = 0) as inserted`,
    [ctx.tenantId, JSON.stringify(records)],
  );
  const created = rows.filter((r) => r.inserted).length;
  return { created, updated: rows.length - created };
}

/** A barcode points at one item, in the file and in the shop. */
async function freeBarcodes<T extends { code: string; barcodes: string[] }>(
  ctx: HandlerContext,
  rows: Record<string, string>[],
  items: T[],
  errors: { row: number; message: string }[],
) {
  const wanted = items.flatMap((i) => i.barcodes);
  if (!wanted.length) return items;
  const { rows: held } = await ctx.tx.query<{ code: string; barcode: string }>(
    'select code, b as barcode from item, unnest(barcodes) b where barcodes && $1',
    [wanted],
  );
  const owner = new Map(held.map((h) => [h.barcode, h.code]));
  const line = (code: string) =>
    rows.findIndex((r) =>
      Object.entries(r).some(([k, v]) => k.trim().toLowerCase() === 'code' && v.trim() === code),
    ) + 2;
  return items.filter((item) => {
    const clash = item.barcodes.find((b) => (owner.get(b) ?? item.code) !== item.code);
    if (clash)
      errors.push({ row: line(item.code), message: `Barcode ${clash} is already on ${owner.get(clash)}` });
    else for (const b of item.barcodes) owner.set(b, item.code);
    return !clash;
  });
}

const preview = async ({ rows, dryRun }: z.output<typeof ImportInput>) => ({
  rows: rows.length,
  mode: dryRun ? 'check only' : 'save',
  first: rows.slice(0, 5).map((r) => Object.values(r).slice(0, 2).join(' ')),
});

export const importActions = [
  defineAction({
    name: 'item.record.import',
    title: 'Import items',
    description:
      'Adds or updates up to 2000 items. Columns: code, name, kind, unit, tax, barcode. dryRun true only checks and lists problems.',
    input: ImportInput,
    output: ImportResult,
    permission: 'item.record.manage',
    risk: 'commit',
    idempotent: false,
    ai,
    preview,
    http: { method: 'POST', path: '/api/v1/item/import' },
    handler: async ({ rows, dryRun }, ctx) => {
      const { good, errors } = checkRows(rows, itemRow);
      const records = (await freeBarcodes(ctx, rows, good, errors)).map((i) => ({
        code: i.code,
        name: i.name,
        kind: i.kind,
        stock_uom: i.uom,
        tax_code: i.taxCode ?? null,
        barcodes: i.barcodes,
      }));
      const counts = dryRun
        ? { created: 0, updated: 0 }
        : await upsert(
            ctx,
            'item',
            ['name', 'kind', 'stock_uom', 'tax_code', 'barcodes'],
            present(rows, {
              kind: 'kind',
              unit: 'stock_uom',
              uom: 'stock_uom',
              tax: 'tax_code',
              barcode: 'barcodes',
            }),
            records,
          );
      ctx.record('import', undefined, { items: { old: null, new: dryRun ? 'checked' : counts } });
      return { ...counts, errors };
    },
  }),
  defineAction({
    name: 'party.record.import',
    title: 'Import customers and suppliers',
    description:
      'Adds or updates up to 2000 parties. Columns: code, name, type (customer, supplier or both), email, phone, taxid.',
    input: ImportInput,
    output: ImportResult,
    permission: 'party.record.manage',
    risk: 'commit',
    idempotent: false,
    ai,
    preview,
    http: { method: 'POST', path: '/api/v1/party/import' },
    handler: async ({ rows, dryRun }, ctx) => {
      // a code is how a second import updates instead of duplicating
      const { good, errors } = checkRows(rows, (row) =>
        row.code ? partyRow(row) : { problem: 'code: required for import' },
      );
      const records = good.map((p) => ({
        code: p.code,
        name: p.name,
        is_customer: p.isCustomer,
        is_supplier: p.isSupplier,
        email: p.email || null,
        phone: p.phone ?? null,
        tax_id: p.taxId ?? null,
      }));
      const counts = dryRun
        ? { created: 0, updated: 0 }
        : await upsert(
            ctx,
            'party',
            ['name', 'is_customer', 'is_supplier', 'email', 'phone', 'tax_id'],
            [
              ...present(rows, { email: 'email', phone: 'phone', taxid: 'tax_id' }),
              ...present(rows, { type: 'is_customer' }),
              ...present(rows, { type: 'is_supplier' }),
            ],
            records,
          );
      ctx.record('import', undefined, { parties: { old: null, new: dryRun ? 'checked' : counts } });
      return { ...counts, errors };
    },
  }),
];
