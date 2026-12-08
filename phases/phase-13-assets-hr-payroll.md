# Phase 13. Assets, HR and payroll

**Goal:** Staff, leave, expenses, salaries and assets, with salary data locked down.

**Needs:** Phase 12.

## Database

- [ ] Asset, employee, attendance, leave ledger, expense, salary and payroll tables

## Backend (`apps/server`)

- [ ] Depreciation, leave accrual, expense approval, payroll run with India statutory components

## Frontend (`apps/web`; admin screens in `apps/admin`)

- [ ] Employee self-service, payroll review, asset register

## AI

- [ ] Leave balance, expense capture from receipt; salary tools only with salary permission

## Wiring

- [ ] Payroll confirm posts through `accounting.post`; payslips via email pipeline

## Exit checks

All must pass before the next phase starts. The definition of done in `docs/04-engineering-standards.md` applies to every item above.

- [ ] Payroll results checked by a payroll practitioner against sample months
- [ ] Salary fields invisible in lists, exports, search, audit view and AI without permission
