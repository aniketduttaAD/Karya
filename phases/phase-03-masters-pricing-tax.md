# Phase 03. Customers, suppliers, items, prices, offers, tax

**Goal:** Everything a transaction needs can be created or imported quickly.

**Needs:** Phase 02.

## Database

- [ ] organisation, party, category, item, price list, offer, tax template, payment term tables
- [ ] Search indexes (trigram)

## Backend (`apps/server`)

- [ ] Pricing resolver and offer engine with price trace
- [ ] Generic tax engine and totals calculator with golden tests
- [ ] Number series, fiscal years
- [ ] CSV and Excel import with validation preview

## Frontend (`apps/web`; admin screens in `apps/admin`)

- [ ] Company setup, parties, items (with variants and barcodes), price lists, offer builder, tax settings
- [ ] Global search and Ctrl/Cmd+K
- [ ] Tours and FAQs for each main page

## AI

- [ ] search and create customers and items, `why_this_price`, help import a list

## Wiring

- [ ] Tax engine is a pure package used by server and by browser preview
- [ ] Item and party pickers support create-in-place

## Exit checks

All must pass before the next phase starts. The definition of done in `docs/04-engineering-standards.md` applies to every item above.

- [ ] Totals match golden cases including inclusive tax, discounts and rounding
- [ ] Import 10,000 items with a clear error file
- [ ] Assistant finds the right customer from a misspelled name and asks when unsure
