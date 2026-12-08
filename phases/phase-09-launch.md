# Phase 09. Onboarding, admin, hardening and public launch

**Goal:** Strangers can sign up and succeed, and you can support and recover them.

**Needs:** Phase 08.

## Database

- [ ] feature_flag, announcements, usage summaries, deletion workflow

## Backend (`apps/server`)

- [ ] Setup by conversation; sample company; daily brief
- [ ] Admin: view and act modes, jobs, email health, AI spend, limits, export and deletion
- [ ] Abuse protection, quotas, privacy requests

## Frontend (`apps/web`; admin screens in `apps/admin`)

- [ ] Marketing page, help centre, checklist, all tours and FAQs, polish pass on every state

## AI

- [ ] Daily brief and guided setup

## Wiring

- [ ] Alerts, runbooks, off-site backups, status page, real email provider (remove `mailpit`), Railway `staging` environment, custom domain

## Exit checks

All must pass before the next phase starts. The definition of done in `docs/04-engineering-standards.md` applies to every item above.

- [ ] Five new business owners complete the first-invoice journey unaided
- [ ] Load targets met with 1,000 seeded tenants
- [ ] Penetration test findings fixed
- [ ] Timed restore drill within target
- [ ] Privacy policy, terms and incident process reviewed by a lawyer
- [ ] **Public launch**
