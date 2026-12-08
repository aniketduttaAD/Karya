# 12. Stock and accounting engines

These two engines decide whether the product can be trusted. Build them as pure code with exhaustive tests before any screen uses them.

## Stock engine

### Moves

Receipt, issue, transfer, manufacture, repack, send to subcontractor, delivery, return, count adjustment. Each becomes one or more signed ledger rows per item and warehouse.

### Apply algorithm

1. Lock `stock_balance` rows in sorted order.
2. Check negative stock, reservation, batch expiry, serial status.
3. Insert ledger and tracking rows.
4. Compute valuation from the previous row (by posting time, then sequence).
5. Insert `stock_valuation`, update balance and bin quantities.
6. Return value changes so accounting can post them.

### Valuation

| Method | Outgoing rate |
| --- | --- |
| Moving average | New average = (old value + incoming value) / new quantity; issues use the current average |
| FIFO | Consume oldest layers |
| LIFO | Consume newest layers (check it is allowed under the accounting standard that applies) |
| Standard | Fixed rate; difference to a variance account |
| Batch-wise | Rate of that batch |

Define and test the odd cases explicitly: negative stock then receipt, return to supplier at a different rate, zero rate, unit conversion rounding, same-timestamp entries.

### Backdated changes

A backdated or cancelled move queues a repost: recompute later `stock_valuation` rows as a new revision, then post the accounting difference. The ledger facts are never edited. While a repost runs, that item and warehouse show "recalculating" and period close is blocked. Closed periods cannot be backdated into.

### Quantities

`projected = actual + ordered + requested + planned − reserved (sales) − reserved (production) − reserved (subcontract)`

### Batches and serials

- Expired batches cannot go out. Auto pick by expiry first, FIFO or LIFO.
- A serial is in one warehouse at a time and only once in stock.
- Returns accept only the batch or serial that went out.
- Trace screen: from supplier receipt to every customer, for recalls.
- Nightly check: ledger totals equal balances, batch sums equal ledger, serial states agree. Differences raise an alert, never auto-fix silently.

### Other

Reservation, pick lists, put-away rules, reorder levels with suggested purchase, cycle counts with variance approval, landed cost, stock ageing, slow and dead stock.

## Accounting engine

### Posting

`post(voucher, lines[])`: validate accounts (leaf, not frozen, same company, party required for receivable and payable), validate period, convert currency, round and put rounding difference to the round-off account, require debits = credits, insert. The database re-checks balance at commit.

Cancel = insert reversing rows linked by `reverses_id`.

### Chart of accounts

Seeded per country and business type with default accounts already mapped (receivable, payable, income, COGS, stock, tax, round-off, cash, bank), so owners never have to choose an account to raise an invoice.

### Capabilities

Journals and recurring journals, payments and reconciliation, bank import and rule matching, advances, write-off, multi-currency with revaluation, cost centres and dimensions, budgets with warn or stop, deferred revenue and expense, inter-company entries, period lock, year close, opening balances.

### Reports

Trial balance, profit and loss, balance sheet, cash flow, general ledger, receivable and payable ageing, party statement, tax registers, stock value reconciled to the stock account, budget against actual. Each report is a SQL query over the ledgers with golden tests; summary tables are only a speed-up and must reconcile.

### Invariants checked nightly

| Check | Must equal |
| --- | --- |
| Sum of all debits | Sum of all credits, per company |
| Receivable and payable control accounts | Payment ledger totals |
| Document outstanding | Payment ledger by document |
| Stock account balance | Stock ledger value (perpetual) |
| Balance sheet | Assets = liabilities + equity |

## India compliance pack (`modules/country/in`)

| Plug-in point | Provides |
| --- | --- |
| Decide tax | CGST and SGST or IGST by place of supply, composition, reverse charge, exports and SEZ |
| Validate document | GSTIN format, HSN, numbering rules, mandatory fields |
| Submit to government | E-invoice IRN and QR, e-way bill, through a provider adapter with retries |
| Returns | GSTR-1, GSTR-3B, GSTR-2B matching |
| Withholding | TDS and TCS under the Income-tax Act 2025 (sections 392 and 393) |
| Payroll | PF, ESI, professional tax, income tax on salary |

GST slabs have been mainly 5%, 18% and 40% since 22 September 2025. Keep rates, thresholds and formats as effective-dated data, check them against official sources when building, and have a chartered accountant sign off the test cases. Someone must keep following the law after launch; that is permanent work.

Other countries start with a generic pack (bookkeeping and simple taxes). Say clearly in the product that generic is not compliance.
