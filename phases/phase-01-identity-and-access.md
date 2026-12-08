# Phase 01. Sign-up, tenants, roles and audit

**Goal:** A stranger can create a business, invite a colleague with a limited role, and see everything that happened.

**Needs:** Phase 00.

## Database

- [x] Better Auth tables under `erp_auth`
- [x] membership, role, role_permission, data_scope, field_policy, approval_limit, record_share, sod_rule, api_key
- [x] platform_user and support_visit

## Backend (`apps/server`)

- [x] Sign-up, verify, sign-in, MFA, passkeys, password reset, sessions
- [x] Idempotent tenant provisioning job; role templates (runs in the request, see ADR 0001)
- [x] Permission resolution with cache and invalidation; field-policy mapper
- [x] Notification and system email through the outbox (sign-in mail is queued directly, see ADR 0001)
- [x] Dispatcher with `scheduled_task`
- [x] Admin API: list tenants, modules, suspend

## Frontend (`apps/web`; admin screens in `apps/admin`)

- [x] Sign-up and first-run flow
- [x] Users, roles (permission grid in plain words), security settings, activity log
- [x] Admin app: staff sign-in, tenant list and tenant page

## AI

- [x] Permission catalogue includes an AI column (exposed or never)

## Wiring

- [x] Session → membership → tenant context middleware is the only source of tenant id
- [x] `membership` changes publish events that clear permission cache (cleared after commit, see ADR 0001)

## Exit checks

All must pass before the next phase starts. The definition of done in `docs/04-engineering-standards.md` applies to every item above.

- [x] Contract test: every action called across tenants returns nothing
- [x] A user without a permission gets no button and a 403 from the API
- [x] Cannot remove the last owner or grant a permission you lack
- [x] Every change appears in the activity log with old and new values

## Status (2026-12-08): complete

Verified on a clean copy with new volumes, in headless Chromium: sign-up and email confirm, first run, two-step sign-in, passkey add and sign-in (virtual authenticator), role create and edit, invite and join as Auditor (no buttons, 403), role change, remove access, last-owner refusal, old and new values, password reset, admin sign-in, modules, suspend and reactivate, both API clients. `pnpm check` and schema tests pass.

Notes:

- Definition of done points 6 (tour, FAQ) and 7 (AI evaluation prompts) are carried to phases 03 and 02, where the plan builds them.
- Passkeys were not tried on a physical authenticator.
- CI has not run on these changes (not pushed).
- Differences and omissions: `docs/adr/0001-phase-01-identity.md`.
