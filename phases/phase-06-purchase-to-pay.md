# Phase 06. Purchase to pay and bill capture

**Goal:** Buy what is needed, receive it, record bills (often from a photo) and pay.

**Needs:** Phase 05.

## Database

- [ ] purchase_request, supplier quote, purchase_order, goods_receipt, purchase_invoice, ai_capture, scorecard

## Backend (`apps/server`)

- [ ] Purchasing state machines and posting; three-way match; approvals by amount
- [ ] Landed cost
- [ ] Document capture job: scan, extract, match, recompute, draft

## Frontend (`apps/web`; admin screens in `apps/admin`)

- [ ] Purchase screens, quote comparison, bill inbox with side-by-side original, payables

## AI

- [ ] `suggest_reorder`, `create_purchase_order_draft`, `capture_supplier_bill`, `what_do_i_owe`

## Wiring

- [ ] Reorder suggestions feed purchase requests
- [ ] Capture runs on the `heavy` queue with usage metering

## Exit checks

All must pass before the next phase starts. The definition of done in `docs/04-engineering-standards.md` applies to every item above.

- [ ] Received-not-billed account clears to zero on a full cycle
- [ ] Duplicate supplier bill is rejected
- [ ] Capture never posts by itself; mismatched totals are highlighted
