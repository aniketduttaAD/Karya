# 11. Selling, buying, pricing, tax and payments

## Selling flow

```mermaid
flowchart LR
  L[Lead] --> Q[Quote] --> SO[Sales order] --> DN[Delivery] --> SI[Invoice] --> P[Payment]
  SO --> SI
  Q --> SI
  SI --> CN[Return or credit note]
```

Any step may be skipped when the business works that way: a counter sale is one invoice that also moves stock.

## Effect of each confirmed document

| Document | Stock | Books | Other |
| --- | --- | --- | --- |
| Quote | none | none | Expires on validity date |
| Sales order | Reserves, updates projected quantity | none | Counts against credit limit |
| Delivery | Out at valuation rate | Cost of goods sold / Stock (perpetual inventory) | Updates order delivered % |
| Invoice | Out only if "update stock" | Receivable / Income and Tax; COGS if it moves stock | Payment ledger entry, due dates |
| Credit note | In, at the original cost | Reverses income and tax | Reduces outstanding or becomes credit |
| Payment | none | Bank or cash / Receivable | Allocations, status |
| Cancel any | Reversing entries | Reversing entries | Blocked while later documents depend on it |

## Checks before confirming

Credit limit (ledger balance + unbilled orders + unbilled deliveries), selling below valuation or minimum price, discount beyond role limit, over-delivery and over-billing beyond tolerance, expired batch, negative stock, locked period, duplicate customer PO number, required tax details.

## Statuses

Derived, never hand-set: Draft, Confirmed, Partly delivered, Delivered, Partly billed, Billed, Unpaid, Partly paid, Overdue, Paid, Returned, Closed, Cancelled.

## Totals order

1. Line price list rate → line discount or margin → rate → amount.
2. Net total.
3. Remove inclusive taxes to find net.
4. Taxes in row order (actual, on net, on previous amount, on previous total, per quantity).
5. Document discount, distributed over lines and taxes.
6. Grand total → rounding → rounded total.
7. Advances → still to be paid.

The same engine is used for sales and purchase, preview and posting.

## Pricing resolution

1. Price list chosen: transaction → party → party group → company default.
2. Item price: match unit, then batch, then party, then valid date; most specific wins; convert units if needed.
3. Offers: filter by item/group/brand, party, warehouse, quantity, amount, dates, coupon; order by priority; apply stacking rules.
4. Manual override within role limits.

Each line stores a `price_trace` so the screen and the assistant can answer "why this price?".

## Offers (one model)

`conditions` (who, what, how much, when) + `benefit` (percent off, amount off, special rate, free items, loyalty points) + `coupon`, `priority`, `stackable`, `max_uses`. Built in the UI as a sentence: "When a *wholesale* customer buys *10 or more* of *Brand X*, give *5% off*."

## Buying flow

```mermaid
flowchart LR
  RQ[Reorder or request] --> RFQ[Ask suppliers] --> SQ[Compare quotes] --> PO[Order] --> GR[Receipt] --> BILL[Bill] --> PAY[Payment]
```

| Document | Stock | Books |
| --- | --- | --- |
| Purchase order | Increases "on order" | none |
| Goods receipt | In, at order rate plus landed charges; rejected quantity to a separate warehouse | Stock / Received-not-billed |
| Bill | In only if "update stock" | Received-not-billed (or Expense) and Input tax / Payable |
| Debit note | Out | Reverses |
| Landed cost | Revalues | Stock / Expense accounts |

Three-way match (order, receipt, bill) with tolerance; mismatches need approval. Supplier bill number must be unique per supplier per year.

## Tax engine

Inputs: company registration, party, place of supply, item tax code, date, charge lines. Output: components with rate, base, amount, account. The engine is generic; the country pack decides which components apply. Rates are effective-dated, so old documents keep their old rates.

## Customer payments

- Methods: cash, UPI QR, bank transfer, gateway payment link (tenant's Razorpay or Cashfree), card machine (recorded), cheque and post-dated cheque, advance, credit, loyalty.
- Money goes straight to the tenant. The platform never holds funds.
- Invoice email and PDF carry a payment link and QR.
- Webhook: tenant-specific URL → verify signature → dedupe event id → check amount and currency → post to a clearing account → settlement entry with fees. A job polls pending requests as a fallback. A browser "success" page never marks anything paid.
- Reminders: configurable schedule before and after due date, stopping automatically once paid or disputed.

## AI tools delivered with this module

`search_customers`, `get_customer_summary`, `create_quote_draft`, `create_order_from_quote`, `create_invoice_draft`, `confirm_invoice` (approval), `send_invoice` (approval), `record_payment` (approval), `why_this_price`, `suggest_reorder`, `create_purchase_order_draft`, `capture_supplier_bill`.
