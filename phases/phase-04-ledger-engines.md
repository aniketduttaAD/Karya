# Phase 04. Accounting and stock ledger engines

**Goal:** The two engines are correct on their own, before any sales screen exists.

**Needs:** Phase 03.

## Database

- [ ] account, gl_entry with yearly partitions, payment_ledger_entry, warehouse, batch, serial, stock ledger, valuation, balance, stock_entry, journal_entry

## Backend (`apps/server`)

- [ ] `accounting.post` and reversal; period locks
- [ ] Stock apply, valuation strategies, reservation, repost queue
- [ ] Chart of accounts seeds by business type
- [ ] Opening balances and opening stock
- [ ] Nightly invariant checks

## Frontend (`apps/web`; admin screens in `apps/admin`)

- [ ] Chart of accounts, journal entry, stock entry (receive, issue, transfer), stock on hand, ledger views

## AI

- [ ] `get_balance`, `get_stock`, `create_stock_transfer_draft`, explain an entry

## Wiring

- [ ] Sales and purchasing will call these only through their `public.ts`

## Exit checks

All must pass before the next phase starts. The definition of done in `docs/04-engineering-standards.md` applies to every item above.

- [ ] Property tests: balance, reversal, stock equals ledger
- [ ] 50 parallel issues of the same item: no negative stock, no deadlock reaching users
- [ ] Backdated receipt reposts correctly and posts the difference
- [ ] Parity scenarios with ERPNext agree or are recorded as intended differences
