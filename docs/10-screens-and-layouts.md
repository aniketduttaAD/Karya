# 10. Screens and layouts

## Navigation

`Home · Sell · Buy · Stock · Money · People · Make · Reports · Settings`. Only enabled modules and permitted pages appear.

| Area | Pages |
| --- | --- |
| Sell | Quotes, Orders, Deliveries, Invoices, Customers, Leads and deals, POS |
| Buy | Requests, Supplier quotes, Orders, Receipts, Bills, Suppliers |
| Stock | Items, Stock on hand, Movements, Counts, Batches and serials, Warehouses |
| Money | Payments, Bank, Accounts, Journals, Taxes, Close |
| People | Team, Attendance, Leave, Expenses, Payroll |
| Make | BOMs, Plans, Work orders, Quality, Assets, Projects |
| Settings | Business, Users and roles, Numbering, Print, Email, Payments, AI, Automation, Data |

## Shell

```text
┌──────────┬──────────────────────────────────────────────────┬─────────────┐
│ Logo     │ [Company ▾]   Search or ask… ⌘K        🔔  ?  👤 │             │
│ Home     ├──────────────────────────────────────────────────┤  Assistant  │
│ Sell     │                                                  │  (toggle)   │
│ Buy      │                   Page content                   │             │
│ Stock    │                                                  │             │
│ Money    │                                                  │             │
│ Reports  │                                                  │             │
│ Settings │                                                  │             │
└──────────┴──────────────────────────────────────────────────┴─────────────┘
```

## Owner home

```text
┌─────────────────────────────────────────────────────────────────────────┐
│ Good morning.   Period: This month ▾          [+ New invoice]           │
├──────────────┬──────────────┬──────────────┬────────────────────────────┤
│ Cash & bank  │ Sales        │ Profit       │ Owed to you / by you       │
│ value, trend │ vs last      │ margin %     │ total, overdue part        │
├──────────────┴──────────────┴──────────────┴────────────────────────────┤
│ Needs you (approvals, overdue follow-ups, low stock, filing dates)      │
├─────────────────────────────────────┬───────────────────────────────────┤
│ Sales and collections, 12 months    │ Top customers · Top items         │
├─────────────────────────────────────┴───────────────────────────────────┤
│ Ask: "why is cash lower than last month?"                               │
└─────────────────────────────────────────────────────────────────────────┘
```

Every tile opens the exact rows behind it. Other roles get their own home: sales (my pipeline, quotes to follow), stock (to receive, to deliver, to count), accountant (to reconcile, to file, to close).

## List page (one pattern for all)

```text
┌─────────────────────────────────────────────────────────────────────────┐
│ Invoices                                   [Import] [+ New invoice]     │
│ [All] [Unpaid] [Overdue] [Drafts] [+ Save view]                         │
│ Search…   Customer ▾  Date ▾  Status ▾  + Filter        Columns ▾  ⬇    │
├──┬──────────┬──────────────┬────────────┬──────────┬──────────┬─────────┤
│☐ │ Number   │ Customer     │ Date       │ Total    │ To pay   │ Status  │
├──┴──────────┴──────────────┴────────────┴──────────┴──────────┴─────────┤
│ 240 invoices · Total 18,40,000 · To pay 4,10,000                        │
└─────────────────────────────────────────────────────────────────────────┘
```

## Document form (quote, order, delivery, invoice, purchase)

```text
┌─────────────────────────────────────────────────────────────────────────┐
│ ‹ Invoices   INV/26-27/00042  [Draft]        [Preview] [Confirm invoice]│
│ Order ✓ → Delivery ✓ → Invoice ● → Payment ○                            │
├───────────────────────────────────────────────────┬─────────────────────┤
│ Customer [ picker ]        Date [ ]  Due [ ]      │ Customer snapshot   │
│ ┌───────────────────────────────────────────────┐ │ Owes 40,000         │
│ │ Item        Qty   Rate   Disc  Tax    Amount  │ │ Limit 1,00,000      │
│ │ + Add line or scan                            │ │ Last price paid     │
│ └───────────────────────────────────────────────┘ ├─────────────────────┤
│ Notes · Terms                 Subtotal / Tax /    │ Activity            │
│ ▸ More (shipping, accounts)   TOTAL               │ comments, emails    │
└───────────────────────────────────────────────────┴─────────────────────┘
```

Behaviour: picking a customer fills terms, price list, tax and address; each line shows why the price applied; warnings (credit limit, low stock, below cost) appear inline before confirming; Confirm opens a summary of effects.

## Record page (customer, item)

Header with name and key figures, tabs: Overview, Transactions, Prices (item) or Statement (party), Activity. The item overview shows stock by warehouse, batches near expiry, 90-day movement and suggested reorder.

## Reports

Left: report list by question ("Who owes me?", "What sells?", "What is not moving?"). Right: filters, chart, table, drill down to documents, save, schedule by email, export.

## Platform admin

```text
Tenants | Users | Usage | Jobs | Email | AI | Flags | Support log | System
Tenant page: status, modules, limits, AI policy, health, activity, [View] [Act as…] [Suspend]
```

View is read only. Act requires a reason and expires in 60 minutes, with a red banner. Tenants see the visit in their log.

## Help on every main page

- A tour of 3 to 6 steps, shown once, replayable.
- `?` opens a drawer with page FAQs and "ask the assistant".
- Setup checklist on Home until complete.
- Sample company that can be explored and deleted.

Content lives beside the feature (`tour.ts`, `faq.md`), and CI fails if a route listed as a main page has none.
