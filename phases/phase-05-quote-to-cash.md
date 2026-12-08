# Phase 05. Quote to cash

**Goal:** Quote, order, deliver, invoice, get paid, by clicking or by asking.

**Needs:** Phase 04.

## Database

- [ ] quotation, sales_order, delivery_note, sales_invoice, payment, gateway, print and email tables

## Backend (`apps/server`)

- [ ] Document state machines and conversions
- [ ] Posting rules; credit limit and selling checks; returns
- [ ] Payments and allocation; UPI QR and gateway links; webhooks
- [ ] PDF through Gotenberg; email pipeline with suppression and limits; reminders; recurring invoices

## Frontend (`apps/web`; admin screens in `apps/admin`)

- [ ] Document form, LineEditor, FlowTrail, lists, customer page and statement
- [ ] Print template picker, email dialog, payment settings
- [ ] Role home for sales

## AI

- [ ] `create_quote_draft`, `create_invoice_draft`, `confirm_invoice`, `send_invoice`, `record_payment`, `who_owes_me`

## Wiring

- [ ] `sales.invoice.posted` → PDF → email → summaries
- [ ] `payment.received` → allocation → reminder cancellation

## Exit checks

All must pass before the next phase starts. The definition of done in `docs/04-engineering-standards.md` applies to every item above.

- [ ] End-to-end journey by UI and again by assistant gives identical ledger rows
- [ ] Duplicate webhook posts once
- [ ] Cancel is blocked when dependent documents exist
- [ ] A new user raises and sends an invoice without help
