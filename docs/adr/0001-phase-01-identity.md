# ADR 0001. Choices made in phase 01 (identity and access)

Date: 2026-12-08. Status: accepted.

## Where the build differs from the phase file or docs

- Staff use ordinary accounts plus a `platform_user` row. They sign up in the app, then `create-superadmin`.
- Sign-in emails (verify, reset) go straight to the `urgent` queue: they belong to no tenant, so the tenant outbox cannot hold them. Invitations use the outbox.
- Tenant provisioning runs inside the request, not as a job. It is idempotent.
- The permission cache is cleared after commit, not by a published event.
- Auth tables live in `public` with an `auth_` prefix, granted only to `erp_auth`.
- The "two-step sign-in required" rule checks `two_factor_enabled` only; a passkey alone does not satisfy it.
- Only an Owner can grant, change or remove the Owner role.

## Not built yet

- Re-authentication before restricted actions.
- Per-tenant IP ranges, idle timeout, single sign-on, Google sign-in.
- QR code for two-step setup (the key is typed or opened by link).
- Activity entries for account-level changes (password, two-step, passkeys): they belong to no business.
- Page tours, FAQs and AI evaluation prompts (definition of done points 6 and 7).
- Tables `data_scope`, `approval_limit`, `record_share`, `sod_rule`, `api_key` exist but nothing enforces them yet.
- Parts of `docs/06` and `docs/14`: bot check at sign-up, IP address in audit events, daily audit checkpoint outside the database, activity search and export, logging of staff reads, separate staff accounts with passkeys.
- A person whose only business is suspended sees the "set up your business" screen, not a suspension notice.
- Sign-in library routes (`/api/auth/*`) are not in the OpenAPI document.
