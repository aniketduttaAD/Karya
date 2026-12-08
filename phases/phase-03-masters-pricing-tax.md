# Phase 03. Customers, suppliers, items, prices, offers, tax

**Goal:** Everything a transaction needs can be created or imported quickly.

**Needs:** Phase 02.

## Database

- [x] organisation, party, category, item, price list, offer, tax template, payment term tables
- [x] Search indexes (trigram)

## Backend (`apps/server`)

- [x] Pricing resolver and offer engine with price trace
- [x] Generic tax engine and totals calculator with golden tests
- [x] Number series, fiscal years
- [x] CSV and Excel import with validation preview

## Frontend (`apps/web`; admin screens in `apps/admin`)

- [x] Company setup, parties, items (with variants and barcodes), price lists, offer builder, tax settings
- [x] Global search and Ctrl/Cmd+K
- [x] Tours and FAQs for each main page

## AI

- [x] search and create customers and items, `why_this_price`, help import a list

## Wiring

- [x] Tax engine is a pure package used by server and by browser preview
- [x] Item and party pickers support create-in-place

## Exit checks

All must pass before the next phase starts. The definition of done in `docs/04-engineering-standards.md` applies to every item above.

- [x] Totals match golden cases including inclusive tax, discounts and rounding
- [x] Import 10,000 items with a clear error file
- [x] Assistant finds the right customer from a misspelled name and asks when unsure

Checked 2026-12-09: CI green and deployed to Railway. The misspelled-name search passes against a real database; the assistant asked which customer was meant in 3 of 3 live Gemini runs with made-up records. What was built smaller than listed, and what is not yet verified, is in `docs/adr/0004-phase-03-masters.md`.
