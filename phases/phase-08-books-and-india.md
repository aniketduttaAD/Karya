# Phase 08. Complete accounting and India compliance

**Goal:** An accountant can reconcile, close and file.

**Needs:** Phase 07.

## Database

- [ ] bank, budget, period close, currency rate and India pack tables

## Backend (`apps/server`)

- [ ] Bank import and matching; advances; write-off; multi-currency revaluation; deferred; budgets; period and year close
- [ ] Financial statements and ageing
- [ ] India pack: GST decision, e-invoice, e-way bill, returns, 2B matching, TDS

## Frontend (`apps/web`; admin screens in `apps/admin`)

- [ ] Reconciliation screen, close checklist, statements with drill-down, tax return workbench

## AI

- [ ] `explain_profit_change`, `match_bank_line` (approval), `prepare_return_summary`

## Wiring

- [ ] Government calls go through one provider adapter with retries and a visible status on the document

## Exit checks

All must pass before the next phase starts. The definition of done in `docs/04-engineering-standards.md` applies to every item above.

- [ ] Statements reconcile to ledgers; balance sheet balances
- [ ] A chartered accountant signs off the tax test cases
- [ ] E-invoice and e-way bill succeed in the government sandbox
- [ ] Closed periods reject every kind of backdating
