# Phase 14. Analytics, automation, customisation and migration

**Goal:** Owners shape the system to their business, and ERPNext users can move in.

**Needs:** Phase 13.

## Database

- [ ] metric, dashboard, report, automation, custom field, webhook, import tables

## Backend (`apps/server`)

- [ ] Metric catalogue, report builder, automation and approval workflows, custom fields, outbound webhooks, ERPNext importer with reconciliation

## Frontend (`apps/web`; admin screens in `apps/admin`)

- [ ] Dashboard builder, rule builder, custom field settings, migration wizard

## AI

- [ ] Build a report or rule from a sentence, shown for review before saving

## Wiring

- [ ] Automations call registry actions under an automation identity

## Exit checks

All must pass before the next phase starts. The definition of done in `docs/04-engineering-standards.md` applies to every item above.

- [ ] An automation cannot exceed its permissions or loop
- [ ] Migrated trial balance and stock value equal the source
- [ ] Slow reports run on a replica or queue without affecting forms
