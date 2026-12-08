# Phase 11. Point of sale

**Goal:** A counter keeps selling when the internet does not.

**Needs:** Phase 10.

## Database

- [ ] POS profile, session, closing, sync batch, number blocks

## Backend (`apps/server`)

- [ ] Shift open and close; idempotent sync; conflict queue

## Frontend (`apps/web`; admin screens in `apps/admin`)

- [ ] Installable POS page with service worker, local catalogue, keyboard and scanner flow, receipt print

## AI

- [ ] Shift summary, unusual discount report

## Wiring

- [ ] Offline sales post as `sales_invoice` with `channel = pos`

## Exit checks

All must pass before the next phase starts. The definition of done in `docs/04-engineering-standards.md` applies to every item above.

- [ ] Two hours offline, then sync: every sale posted exactly once
- [ ] Cash count differences recorded and approved
- [ ] Works on a low-end tablet
