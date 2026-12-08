# Phase 07. Complete stock

**Goal:** Batches, serials, expiry, picking, counting and reorder work at warehouse speed.

**Needs:** Phase 06.

## Database

- [ ] reservation, pick_list, putaway_rule, reorder_rule, stock_count, repost_request, bundle_line

## Backend (`apps/server`)

- [ ] Batch and serial selection and trace; expiry rules
- [ ] Picking, put-away, cycle count with approval
- [ ] Reorder levels, ageing, slow and dead stock

## Frontend (`apps/web`; admin screens in `apps/admin`)

- [ ] Warehouse screens with barcode input and phone-friendly layouts, count sheets, trace view
- [ ] Stock home

## AI

- [ ] `near_expiry`, `dead_stock`, `trace_batch`, `start_count_draft`

## Wiring

- [ ] Delivery and receipt use the same tracking selector component and server rules

## Exit checks

All must pass before the next phase starts. The definition of done in `docs/04-engineering-standards.md` applies to every item above.

- [ ] Recall trace lists every affected customer
- [ ] Count posts only after approval
- [ ] Nightly stock reconciliation clean on seeded year of data
