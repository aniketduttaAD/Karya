# Phase 12. Manufacturing, subcontracting and quality

**Goal:** Plan, make, inspect and cost products.

**Needs:** Phase 11.

## Database

- [ ] BOM, operations, work centres, plan, work order, job card, subcontract, inspection tables

## Backend (`apps/server`)

- [ ] Requirement planning, WIP posting, costing and variance, inspection gates

## Frontend (`apps/web`; admin screens in `apps/admin`)

- [ ] BOM tree, plan board, shop-floor job card screen, inspection forms

## AI

- [ ] `can_i_make`, `plan_production_draft`, quality summary

## Wiring

- [ ] Production plan reads open orders and reorder rules; creates purchase requests

## Exit checks

All must pass before the next phase starts. The definition of done in `docs/04-engineering-standards.md` applies to every item above.

- [ ] Multi-level BOM cost matches ERPNext scenarios
- [ ] Finished goods value equals materials plus operations less scrap
