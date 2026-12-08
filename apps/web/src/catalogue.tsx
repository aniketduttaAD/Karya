import type {
  CompanyList,
  GroupList,
  ImportResult,
  ItemList,
  OfferList,
  PartyList,
  PriceLists,
  Quote,
  TaxTemplateList,
  TermList,
} from '@erp/contracts';
import { calculate } from '@erp/tax';
import { api, Button, ErrorText, Field, Form, Loaded, post, text } from '@erp/ui';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState, type ReactNode, type SelectHTMLAttributes } from 'react';
import { Picker } from './find.js';
import { readRows, toCsv, type Row } from './spreadsheet.js';

type Can = { permissions: string[] };

const useList = <T,>(path: string) => useQuery({ queryKey: [path], queryFn: () => api<T>(path) });
const useRefresh = () => {
  const client = useQueryClient();
  return () => client.invalidateQueries();
};
/** An empty box means "not given", never an empty string. */
const optional = (data: FormData, name: string) => text(data, name).trim() || undefined;

function Page({
  title,
  tour,
  faq,
  children,
}: {
  title: string;
  tour: string[];
  faq: [string, string][];
  children: ReactNode;
}) {
  return (
    <section className="space-y-4">
      <h1 className="text-xl font-semibold">{title}</h1>
      <details className="text-sm">
        <summary className="cursor-pointer text-accent">Show me around</summary>
        <ol className="list-decimal pl-5">
          {tour.map((step) => (
            <li key={step}>{step}</li>
          ))}
        </ol>
        <dl className="mt-2">
          {faq.map(([q, a]) => (
            <div key={q}>
              <dt className="font-semibold">{q}</dt>
              <dd className="text-muted">{a}</dd>
            </div>
          ))}
        </dl>
      </details>
      {children}
    </section>
  );
}

const Select = ({
  label,
  options,
  ...props
}: SelectHTMLAttributes<HTMLSelectElement> & { label: string; options: [string, string][] }) => (
  <label className="flex flex-col gap-1 text-sm text-muted">
    {label}
    <select className="rounded border border-line bg-surface px-3 py-2 text-ink" {...props}>
      {options.map(([value, name]) => (
        <option key={value} value={value}>
          {name}
        </option>
      ))}
    </select>
  </label>
);

const Check = ({ label, name, on }: { label: string; name: string; on?: boolean | undefined }) => (
  <label className="flex gap-2 text-sm">
    <input type="checkbox" name={name} defaultChecked={on} />
    {label}
  </label>
);

function Table({ caption, head, rows }: { caption: string; head: string[]; rows: ReactNode[][] }) {
  return (
    <div className="overflow-x-auto">
      <table className="w-full border border-line bg-surface text-left text-sm">
        <caption className="sr-only">{caption}</caption>
        <thead>
          <tr>
            {head.map((h) => (
              <th key={h} scope="col" className="border-b border-line px-3 py-2 text-muted">
                {h}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((cells, i) => (
            <tr key={i} className="border-b border-line">
              {cells.map((cell, n) => (
                <td key={n} className="px-3 py-2">
                  {cell}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

const Empty = ({ children }: { children: ReactNode }) => <p className="text-muted">{children}</p>;

const BATCH = 2000;

/** Checks the whole file first, shows what is wrong, and saves only when asked. */
export function Import({ path, columns }: { path: string; columns: string[] }) {
  const refresh = useRefresh();
  const [rows, setRows] = useState<Row[]>([]);
  const run = useMutation({
    mutationFn: async (dryRun: boolean) => {
      const total = { dryRun, created: 0, updated: 0, errors: [] as ImportResult['errors'] };
      for (let from = 0; from < rows.length; from += BATCH) {
        const part = await post<ImportResult>(path, { rows: rows.slice(from, from + BATCH), dryRun });
        total.created += part.created;
        total.updated += part.updated;
        total.errors.push(...part.errors.map((e) => ({ ...e, row: e.row + from })));
      }
      if (!dryRun) await refresh();
      return total;
    },
  });
  const pick = useMutation({ mutationFn: async (file: File) => setRows(await readRows(file)) });
  const download = (name: string, lines: (string | number)[][]) => {
    const url = URL.createObjectURL(new Blob([toCsv(lines)], { type: 'text/csv' }));
    Object.assign(document.createElement('a'), { href: url, download: name }).click();
    URL.revokeObjectURL(url);
  };
  const result = run.data;
  return (
    <details className="space-y-2 rounded border border-line bg-surface p-3">
      <summary className="cursor-pointer">Import from CSV or Excel</summary>
      <p className="text-sm text-muted">
        First line: {columns.join(', ')}. Rows with a code you already have update that record.{' '}
        <button type="button" className="underline" onClick={() => download('template.csv', [columns])}>
          Get an empty file
        </button>
      </p>
      <label className="flex flex-col gap-1 text-sm text-muted">
        File
        <input
          type="file"
          accept=".csv,.xlsx"
          onChange={(e) => {
            run.reset();
            setRows([]);
            if (e.target.files?.[0]) pick.mutate(e.target.files[0]);
          }}
        />
      </label>
      <ErrorText error={pick.error} />
      {rows.length > 0 && (
        <p className="flex flex-wrap items-center gap-3">
          {rows.length} rows read.
          <Button disabled={run.isPending} onClick={() => run.mutate(true)}>
            Check
          </Button>
          {result?.dryRun && result.errors.length < rows.length && (
            <Button disabled={run.isPending} onClick={() => run.mutate(false)}>
              Save {rows.length - result.errors.length} good rows
            </Button>
          )}
        </p>
      )}
      {run.isPending && <p role="status">Working…</p>}
      <ErrorText error={run.error} />
      {result && (
        <div role="status" className="space-y-1 text-sm">
          <p>
            {result.dryRun
              ? `${result.errors.length} rows have problems.`
              : `${result.created} added, ${result.updated} updated, ${result.errors.length} skipped.`}
          </p>
          {result.errors.slice(0, 5).map((e) => (
            <p key={e.row}>
              Row {e.row}: {e.message}
            </p>
          ))}
          {result.errors.length > 0 && (
            <button
              type="button"
              className="underline"
              onClick={() =>
                download('errors.csv', [
                  ['row', 'problem', ...Object.keys(rows[0]!)],
                  ...result.errors.map((e) => [e.row, e.message, ...Object.values(rows[e.row - 2] ?? {})]),
                ])
              }
            >
              Download all problems
            </button>
          )}
        </div>
      )}
    </details>
  );
}

const useSearch = () => useState(() => new URLSearchParams(location.search).get('q') ?? '');
const SearchBox = ({ value, set }: { value: string; set: (v: string) => void }) => (
  <Field label="Find" type="search" required={false} value={value} onChange={(e) => set(e.target.value)} />
);

export function PartiesPage({ permissions }: Can) {
  const [search, setSearch] = useSearch();
  const list = useList<PartyList>(`/party/records?search=${encodeURIComponent(search)}`);
  const groups = useList<GroupList>('/party/groups');
  const terms = useQuery({
    queryKey: ['/org/terms'],
    queryFn: () => api<TermList>('/org/terms'),
    retry: false,
  });
  const lists = useQuery({
    queryKey: ['/pricing/lists'],
    queryFn: () => api<PriceLists>('/pricing/lists'),
    retry: false,
  });
  const [editing, setEditing] = useState<PartyList['items'][number] | 'new'>();
  const refresh = useRefresh();
  const canManage = permissions.includes('party.record.manage');
  const current = editing === 'new' ? undefined : editing;
  const customerGroups = groups.data?.items.filter((g) => g.kind === 'customer') ?? [];
  const named = (items: { id: string; name: string }[] = []): [string, string][] => [
    ['', 'None'],
    ...items.map((i): [string, string] => [i.id, i.name]),
  ];
  return (
    <Page
      title="Customers and suppliers"
      tour={[
        'Find a record by typing part of its name, even with a spelling mistake.',
        'Use New to add one, or import a whole list from a spreadsheet.',
        'Give a customer a price list or group to change what they pay.',
      ]}
      faq={[
        ['Can one record be both?', 'Yes. Tick customer and supplier.'],
        ['What is the code?', 'A short id. Leave it empty and one is made for you.'],
      ]}
    >
      <SearchBox value={search} set={setSearch} />
      <Loaded query={list}>
        {({ items }) =>
          items.length ? (
            <Table
              caption="Customers and suppliers"
              head={['Name', 'Code', 'Type', 'Phone', 'Email', '']}
              rows={items.map((p) => [
                p.name,
                p.code,
                [p.isCustomer && 'Customer', p.isSupplier && 'Supplier'].filter(Boolean).join(', '),
                p.phone,
                p.email,
                canManage && (
                  <button type="button" className="underline" onClick={() => setEditing(p)}>
                    Edit {p.name}
                  </button>
                ),
              ])}
            />
          ) : (
            <Empty>{search ? 'Nothing matches.' : 'No customers or suppliers yet.'}</Empty>
          )
        }
      </Loaded>
      {canManage && (
        <>
          <Button onClick={() => setEditing('new')}>New</Button>
          {editing && (
            <Form
              key={current?.id ?? 'new'}
              submit="Save"
              action={async (data) => {
                await post('/party/records', {
                  id: current?.id,
                  code: optional(data, 'code'),
                  name: text(data, 'name'),
                  isCustomer: data.has('isCustomer'),
                  isSupplier: data.has('isSupplier'),
                  email: text(data, 'email'),
                  phone: optional(data, 'phone'),
                  taxId: optional(data, 'taxId'),
                  groupId: optional(data, 'groupId'),
                  priceListId: optional(data, 'priceListId'),
                  paymentTermId: optional(data, 'paymentTermId'),
                });
                setEditing(undefined);
                await refresh();
              }}
            >
              <Field label="Name" name="name" defaultValue={current?.name} />
              <Field label="Code" name="code" required={false} defaultValue={current?.code} />
              <Check label="Customer" name="isCustomer" on={current?.isCustomer ?? true} />
              <Check label="Supplier" name="isSupplier" on={current?.isSupplier} />
              <Field
                label="Email"
                name="email"
                type="email"
                required={false}
                defaultValue={current?.email ?? ''}
              />
              <Field label="Phone" name="phone" required={false} defaultValue={current?.phone ?? ''} />
              <Field label="Tax number" name="taxId" required={false} defaultValue={current?.taxId ?? ''} />
              <Select
                label="Group"
                name="groupId"
                defaultValue={current?.groupId ?? ''}
                options={named(customerGroups)}
              />
              <Select
                label="Price list"
                name="priceListId"
                defaultValue={current?.priceListId ?? ''}
                options={named(lists.data?.items)}
              />
              <Select
                label="Payment term"
                name="paymentTermId"
                defaultValue={current?.paymentTermId ?? ''}
                options={named(terms.data?.items)}
              />
            </Form>
          )}
          <details>
            <summary className="cursor-pointer">Add a customer group</summary>
            <Form
              submit="Add group"
              done="Added."
              action={async (data) => {
                await post('/party/groups', { kind: 'customer', name: text(data, 'name') });
                await refresh();
              }}
            >
              <Field label="Group name" name="name" />
            </Form>
          </details>
          <Import path="/party/import" columns={['code', 'name', 'type', 'email', 'phone', 'taxid']} />
        </>
      )}
    </Page>
  );
}

const pairs = (value: string) =>
  Object.fromEntries(
    value
      .split(',')
      .map((p) => p.split('=').map((s) => s.trim()))
      .filter(([k, v]) => k && v),
  );

export function ItemsPage({ permissions }: Can) {
  const [search, setSearch] = useSearch();
  const list = useList<ItemList>(`/item/records?search=${encodeURIComponent(search)}`);
  const [editing, setEditing] = useState<
    ItemList['items'][number] | { variantOf: ItemList['items'][number] } | 'new'
  >();
  const refresh = useRefresh();
  const canManage = permissions.includes('item.record.manage');
  const parent = typeof editing === 'object' && 'variantOf' in editing ? editing.variantOf : undefined;
  const current = typeof editing === 'object' && 'id' in editing ? editing : undefined;
  const base = current ?? parent;
  return (
    <Page
      title="Items"
      tour={[
        'Find an item by name, code or barcode. A barcode scanner types into the Find box.',
        'Use New for one item, or import a list.',
        'Use Add variant for sizes or colours of an item.',
      ]}
      faq={[
        ['How is tax chosen?', 'Type the name of a tax setting in Tax code.'],
        ['Where is the price?', 'On the Prices page, per price list.'],
      ]}
    >
      <SearchBox value={search} set={setSearch} />
      <Loaded query={list}>
        {({ items }) =>
          items.length ? (
            <Table
              caption="Items"
              head={['Name', 'Code', 'Unit', 'Tax', 'Barcodes', '']}
              rows={items.map((i) => [
                [i.name, ...Object.values(i.attributes)].join(' · '),
                i.code,
                i.uom,
                i.taxCode,
                i.barcodes.join(', '),
                canManage && (
                  <span className="flex gap-2">
                    <button type="button" className="underline" onClick={() => setEditing(i)}>
                      Edit {i.code}
                    </button>
                    <button type="button" className="underline" onClick={() => setEditing({ variantOf: i })}>
                      Add variant of {i.code}
                    </button>
                  </span>
                ),
              ])}
            />
          ) : (
            <Empty>{search ? 'Nothing matches.' : 'No items yet.'}</Empty>
          )
        }
      </Loaded>
      {canManage && (
        <>
          <Button onClick={() => setEditing('new')}>New item</Button>
          {editing && (
            <Form
              key={current?.id ?? parent?.id ?? 'new'}
              submit="Save item"
              action={async (data) => {
                await post('/item/records', {
                  id: current?.id,
                  parentId: current?.parentId ?? parent?.id,
                  groupId: base?.groupId ?? undefined,
                  code: text(data, 'code'),
                  name: text(data, 'name'),
                  kind: text(data, 'kind'),
                  uom: text(data, 'uom'),
                  taxCode: optional(data, 'taxCode'),
                  barcodes: text(data, 'barcodes')
                    .split(',')
                    .map((b) => b.trim())
                    .filter(Boolean),
                  attributes: pairs(text(data, 'attributes')),
                });
                setEditing(undefined);
                await refresh();
              }}
            >
              <Field label="Code" name="code" defaultValue={current?.code} />
              <Field label="Name" name="name" defaultValue={base?.name} />
              <Select
                label="Kind"
                name="kind"
                defaultValue={base?.kind ?? 'goods'}
                options={[
                  ['goods', 'Goods'],
                  ['service', 'Service'],
                ]}
              />
              <Field label="Unit" name="uom" defaultValue={base?.uom ?? 'Nos'} />
              <Field label="Tax code" name="taxCode" required={false} defaultValue={base?.taxCode ?? ''} />
              <Field
                label="Barcodes, separated by commas"
                name="barcodes"
                required={false}
                defaultValue={current?.barcodes.join(', ')}
              />
              <Field
                label="Variant details, such as size=L, colour=Red"
                name="attributes"
                required={false}
                defaultValue={Object.entries(current?.attributes ?? {})
                  .map(([k, v]) => `${k}=${v}`)
                  .join(', ')}
              />
            </Form>
          )}
          <Import path="/item/import" columns={['code', 'name', 'kind', 'unit', 'tax', 'barcode']} />
        </>
      )}
    </Page>
  );
}

function QuoteBox({ permissions }: Can) {
  const quote = useMutation({
    mutationFn: (data: FormData) =>
      post<Quote>('/pricing/quote', {
        lines: [{ itemId: text(data, 'itemId'), qty: text(data, 'qty') }],
        partyId: optional(data, 'partyId'),
        coupon: optional(data, 'coupon'),
      }),
  });
  return (
    <section className="space-y-2">
      <h2 className="font-semibold">Why this price</h2>
      <form
        className="flex flex-col items-start gap-3"
        onSubmit={(e) => {
          e.preventDefault();
          quote.mutate(new FormData(e.currentTarget));
        }}
      >
        <Picker
          label="Item to price"
          name="itemId"
          kind="item"
          canCreate={permissions.includes('item.record.manage')}
        />
        <Picker
          label="Customer, if any"
          name="partyId"
          kind="party"
          canCreate={permissions.includes('party.record.manage')}
        />
        <Field label="Quantity" name="qty" defaultValue="1" inputMode="decimal" />
        <Field label="Coupon" name="coupon" required={false} />
        <Button type="submit">Work out price</Button>
      </form>
      <ErrorText error={quote.error} />
      {quote.data && (
        <div role="status" className="rounded border border-line bg-surface p-3 text-sm">
          {quote.data.lines.map((l) => (
            <ol key={l.itemId} className="list-decimal pl-5">
              {l.trace.map((step) => (
                <li key={step}>{step}</li>
              ))}
            </ol>
          ))}
          <p>
            Before tax {quote.data.netTotal} {quote.data.currency}
          </p>
          {quote.data.taxes.map((t) => (
            <p key={`${t.component}${t.rate}`}>
              {t.component} {t.rate}%: {t.amount}
            </p>
          ))}
          <p className="font-semibold">
            Total {quote.data.grandTotal} {quote.data.currency}
          </p>
        </div>
      )}
    </section>
  );
}

export function PricesPage({ permissions }: Can) {
  const lists = useList<PriceLists>('/pricing/lists');
  const offers = useList<OfferList>('/pricing/offers');
  const refresh = useRefresh();
  const canManage = permissions.includes('pricing.price.manage');
  const today = new Date().toLocaleDateString('en-CA');
  return (
    <Page
      title="Prices and offers"
      tour={[
        'Make a price list, such as Retail.',
        'Set the price of each item in it. A later date takes over on that day.',
        'Add offers, then try a price to see every step.',
      ]}
      faq={[
        ['Which price list is used?', "The customer's own, else the company's, else the first by name."],
        ['Do offers add up?', 'Only offers marked “can be combined”.'],
      ]}
    >
      <Loaded query={lists}>
        {({ items }) =>
          items.length ? (
            <p>Price lists: {items.map((l) => `${l.name} (${l.currency})`).join(', ')}</p>
          ) : (
            <Empty>No price lists yet.</Empty>
          )
        }
      </Loaded>
      {canManage && (
        <>
          <details>
            <summary className="cursor-pointer">New price list</summary>
            <Form
              submit="Add price list"
              done="Added."
              action={async (data) => {
                await post('/pricing/lists', { name: text(data, 'name'), currency: text(data, 'currency') });
                await refresh();
              }}
            >
              <Field label="Price list name" name="name" />
              <Field label="Currency, such as INR" name="currency" minLength={3} maxLength={3} />
            </Form>
          </details>
          <details>
            <summary className="cursor-pointer">Set a price</summary>
            <Form
              submit="Set price"
              done="Saved."
              action={async (data) => {
                await post('/pricing/prices', {
                  priceListId: text(data, 'priceListId'),
                  itemId: text(data, 'itemId'),
                  partyId: optional(data, 'partyId'),
                  rate: text(data, 'rate'),
                  validFrom: optional(data, 'validFrom'),
                });
                await refresh();
              }}
            >
              <Select
                label="Price list"
                name="priceListId"
                options={(lists.data?.items ?? []).map((l) => [l.id, l.name])}
              />
              <Picker
                label="Item"
                name="itemId"
                kind="item"
                canCreate={permissions.includes('item.record.manage')}
              />
              <Picker
                label="Only for this customer"
                name="partyId"
                kind="party"
                canCreate={permissions.includes('party.record.manage')}
              />
              <Field label="Price" name="rate" inputMode="decimal" />
              <Field label="From" name="validFrom" type="date" required={false} />
            </Form>
          </details>
          <details>
            <summary className="cursor-pointer">New offer</summary>
            <Form
              submit="Add offer"
              done="Added."
              action={async (data) => {
                const itemId = optional(data, 'itemId');
                await post('/pricing/offers', {
                  name: text(data, 'name'),
                  itemIds: itemId ? [itemId] : [],
                  benefit: text(data, 'benefit'),
                  value: text(data, 'value'),
                  minQty: optional(data, 'minQty'),
                  couponCode: optional(data, 'couponCode'),
                  stackable: data.has('stackable'),
                  startsOn: text(data, 'startsOn'),
                  endsOn: optional(data, 'endsOn'),
                });
                await refresh();
              }}
            >
              <Field label="Offer name" name="name" />
              <Picker label="Only this item" name="itemId" kind="item" />
              <Select
                label="Gives"
                name="benefit"
                options={[
                  ['percent_off', 'Percent off'],
                  ['amount_off', 'Amount off each'],
                  ['special_rate', 'Special price'],
                ]}
              />
              <Field label="Value" name="value" inputMode="decimal" />
              <Field label="Minimum quantity" name="minQty" inputMode="decimal" required={false} />
              <Field label="Coupon code" name="couponCode" required={false} />
              <Check label="Can be combined with other offers" name="stackable" />
              <Field label="Starts" name="startsOn" type="date" defaultValue={today} />
              <Field label="Ends" name="endsOn" type="date" required={false} />
            </Form>
          </details>
        </>
      )}
      <Loaded query={offers}>
        {({ items }) =>
          items.length ? (
            <Table
              caption="Offers"
              head={['Offer', 'Gives', 'Value', 'From', 'To']}
              rows={items.map((o) => [
                o.name,
                o.benefit.replace('_', ' '),
                o.value,
                o.startsOn,
                o.endsOn ?? '—',
              ])}
            />
          ) : (
            <Empty>No offers yet.</Empty>
          )
        }
      </Loaded>
      <QuoteBox permissions={permissions} />
    </Page>
  );
}

const trial = (rate: string, inclusive: boolean) => {
  try {
    const totals = calculate({
      currency: 'XXX',
      precision: 2,
      lines: [
        { qty: '1', rate: '1000', taxes: [{ component: 'Tax', chargeType: 'on_net', rate, inclusive }] },
      ],
    });
    return `On a price of 1000: before tax ${totals.netTotal}, tax ${totals.taxTotal}, total ${totals.grandTotal}.`;
  } catch {
    return 'Enter a rate to see an example.';
  }
};

export function TaxPage({ permissions }: Can) {
  const list = useList<TaxTemplateList>('/tax/templates');
  const refresh = useRefresh();
  const [rate, setRate] = useState('');
  const [inclusive, setInclusive] = useState(false);
  return (
    <Page
      title="Tax settings"
      tour={[
        'Give a tax setting a name, such as GST18.',
        'Add its parts, one per line.',
        'Put the same name in an item’s Tax code.',
      ]}
      faq={[
        [
          'A rate changed. What now?',
          'Add the same name again with the new date. Older dates keep the old rate.',
        ],
        ['What does “included” mean?', 'The price already holds the tax, so it is worked back out.'],
      ]}
    >
      <Loaded query={list}>
        {({ items }) =>
          items.length ? (
            <Table
              caption="Tax settings"
              head={['Name', 'From', 'Parts']}
              rows={items.map((t) => [
                t.name,
                t.validFrom,
                t.rows.map((r) => `${r.component} ${r.rate}%${r.inclusive ? ' included' : ''}`).join(', '),
              ])}
            />
          ) : (
            <Empty>No tax settings yet.</Empty>
          )
        }
      </Loaded>
      {permissions.includes('tax.template.manage') && (
        <Form
          submit="Add tax settings"
          done="Added."
          action={async (data) => {
            const parts = [1, 2].flatMap((n) => {
              const component = optional(data, `component${n}`);
              const value = n === 1 ? rate : optional(data, 'rate2');
              return component && value ? [{ component, rate: value, inclusive }] : [];
            });
            await post('/tax/templates', {
              name: text(data, 'name'),
              rows: parts,
              validFrom: optional(data, 'validFrom'),
            });
            setRate('');
            await refresh();
          }}
        >
          <Field label="Name" name="name" />
          <Field label="Tax name, such as VAT" name="component1" />
          <Field
            label="Rate %"
            name="rate1"
            inputMode="decimal"
            value={rate}
            onChange={(e) => setRate(e.target.value)}
          />
          <Field label="Second tax name" name="component2" required={false} />
          <Field label="Second rate %" name="rate2" inputMode="decimal" required={false} />
          <label className="flex gap-2 text-sm">
            <input type="checkbox" checked={inclusive} onChange={(e) => setInclusive(e.target.checked)} />
            Prices already include this tax
          </label>
          <p className="text-sm text-muted">{trial(rate, inclusive)}</p>
          <Field label="From" name="validFrom" type="date" required={false} />
        </Form>
      )}
    </Page>
  );
}

export function CompanyPage({ permissions }: Can) {
  const companies = useList<CompanyList>('/org/companies');
  const terms = useList<TermList>('/org/terms');
  const lists = useQuery({
    queryKey: ['/pricing/lists'],
    queryFn: () => api<PriceLists>('/pricing/lists'),
    retry: false,
  });
  const refresh = useRefresh();
  const canManage = permissions.includes('org.company.manage');
  const [editing, setEditing] = useState<CompanyList['items'][number] | 'new'>();
  const current = editing === 'new' ? undefined : editing;
  return (
    <Page
      title="Company"
      tour={[
        'Add your company with its currency and the month its year starts.',
        'Choose the price list it normally sells from.',
        'Add the payment terms you offer.',
      ]}
      faq={[['What happens on saving?', 'A fiscal year and document numbering are set up for you.']]}
    >
      <Loaded query={companies}>
        {({ items }) =>
          items.length ? (
            <Table
              caption="Companies"
              head={['Name', 'Country', 'Currency', 'Year', '']}
              rows={items.map((c) => [
                c.name,
                c.country,
                c.currency,
                c.fiscalYear,
                canManage && (
                  <button type="button" className="underline" onClick={() => setEditing(c)}>
                    Edit {c.name}
                  </button>
                ),
              ])}
            />
          ) : (
            <Empty>No company yet. Add one to start.</Empty>
          )
        }
      </Loaded>
      {canManage && (
        <>
          <Button onClick={() => setEditing('new')}>New company</Button>
          {editing && (
            <Form
              key={current?.id ?? 'new'}
              submit="Save company"
              action={async (data) => {
                await post('/org/companies', {
                  id: current?.id,
                  name: text(data, 'name'),
                  country: text(data, 'country'),
                  currency: text(data, 'currency'),
                  taxId: optional(data, 'taxId'),
                  fiscalStartMonth: optional(data, 'month'),
                  priceListId: optional(data, 'priceListId'),
                });
                setEditing(undefined);
                await refresh();
              }}
            >
              <Field label="Company name" name="name" defaultValue={current?.name} />
              <Field
                label="Country code, such as IN"
                name="country"
                maxLength={2}
                defaultValue={current?.country}
              />
              <Field
                label="Currency, such as INR"
                name="currency"
                maxLength={3}
                defaultValue={current?.currency}
              />
              <Field label="Tax number" name="taxId" required={false} defaultValue={current?.taxId ?? ''} />
              {!current && (
                <Field
                  label="Month the year starts (1 to 12)"
                  name="month"
                  type="number"
                  min={1}
                  max={12}
                  defaultValue={4}
                />
              )}
              <Select
                label="Sells from price list"
                name="priceListId"
                defaultValue={current?.priceListId ?? ''}
                options={[
                  ['', 'None'],
                  ...(lists.data?.items ?? []).map((l): [string, string] => [l.id, l.name]),
                ]}
              />
            </Form>
          )}
        </>
      )}
      <h2 className="font-semibold">Payment terms</h2>
      <Loaded query={terms}>
        {({ items }) =>
          items.length ? (
            <ul>
              {items.map((t) => (
                <li key={t.id}>
                  {t.name}: due in {t.dueDays} days
                </li>
              ))}
            </ul>
          ) : (
            <Empty>No payment terms yet.</Empty>
          )
        }
      </Loaded>
      {canManage && (
        <Form
          submit="Add term"
          action={async (data) => {
            await post('/org/terms', { name: text(data, 'name'), dueDays: text(data, 'days') });
            await refresh();
          }}
        >
          <Field label="Term name, such as 30 days" name="name" />
          <Field label="Due after how many days" name="days" type="number" min={0} />
        </Form>
      )}
    </Page>
  );
}
