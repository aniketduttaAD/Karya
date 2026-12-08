# Phase 10. CRM, support, projects and portal

**Goal:** The whole customer relationship lives beside the money.

**Needs:** Phase 09.

## Database

- [ ] CRM, ticket, SLA, project, task, time entry tables

## Backend (`apps/server`)

- [ ] Pipeline, activities, inbound email, SLA timers, time billing, external portal roles

## Frontend (`apps/web`; admin screens in `apps/admin`)

- [ ] Pipeline board, ticket inbox, project board and timeline, portal

## AI

- [ ] Customer summary, follow-up drafts, suggested ticket replies

## Wiring

- [ ] Deal → quote and time → invoice reuse sales actions

## Exit checks

All must pass before the next phase starts. The definition of done in `docs/04-engineering-standards.md` applies to every item above.

- [ ] Portal user can reach only their own party's data (tested for every portal action)
- [ ] SLA timers respect business hours
