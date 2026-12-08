# Phase 01. Sign-up, tenants, roles and audit

**Goal:** A stranger can create a business, invite a colleague with a limited role, and see everything that happened.

**Needs:** Phase 00.

## Database

- [ ] Better Auth tables under `erp_auth`
- [ ] membership, role, role_permission, data_scope, field_policy, approval_limit, record_share, sod_rule, api_key
- [ ] platform_user and support_visit

## Backend (`apps/server`)

- [ ] Sign-up, verify, sign-in, MFA, passkeys, password reset, sessions
- [ ] Idempotent tenant provisioning job; role templates
- [ ] Permission resolution with cache and invalidation; field-policy mapper
- [ ] Notification and system email through the outbox
- [ ] Dispatcher with `scheduled_task`
- [ ] Admin API: list tenants, modules, suspend

## Frontend (`apps/web`; admin screens in `apps/admin`)

- [ ] Sign-up and first-run flow
- [ ] Users, roles (permission grid in plain words), security settings, activity log
- [ ] Admin app: staff sign-in, tenant list and tenant page

## AI

- [ ] Permission catalogue includes an AI column (exposed or never)

## Wiring

- [ ] Session → membership → tenant context middleware is the only source of tenant id
- [ ] `membership` changes publish events that clear permission cache

## Exit checks

All must pass before the next phase starts. The definition of done in `docs/04-engineering-standards.md` applies to every item above.

- [ ] Contract test: every action called across tenants returns nothing
- [ ] A user without a permission gets no button and a 403 from the API
- [ ] Cannot remove the last owner or grant a permission you lack
- [ ] Every change appears in the activity log with old and new values
