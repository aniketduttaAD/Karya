# 06. Security, access and audit

## Tenant isolation: five independent layers

1. Session decides the tenant; clients cannot name another one.
2. Every action receives a tenant context; there is no unscoped repository method.
3. PostgreSQL forced row security, with a runtime role that cannot bypass it.
4. Composite foreign keys stop cross-tenant references.
5. File paths, cache keys, queue payloads, search and embeddings are all prefixed or filtered by tenant.

A test suite creates two tenants and calls every registered action as tenant B against tenant A's ids. Any success fails the build.

## Authentication

- Email and password (breached-password check, Argon2id or scrypt), email verification, Google sign-in.
- Passkeys and TOTP. Required for Owner, Admin and all platform staff.
- HTTP-only, secure, same-site cookies; short idle timeout configurable per tenant; device list and remote sign-out.
- Optional per tenant: allowed IP ranges, login hours, SSO.

## Authorisation order

| Step | Check |
| --- | --- |
| 1 | Tenant active and module enabled |
| 2 | Membership active, login restrictions met |
| 3 | A role grants the permission and none denies it |
| 4 | Record is inside the member's data scope or shared with them |
| 5 | Field policies hide, mask or lock fields |
| 6 | Approval limits and separation-of-duties rules pass |

Role templates: Owner, Admin, Accountant, Sales, Purchase, Stock, Cashier, Auditor (read only), and external customer/supplier. Tenants copy and edit them. Nobody can grant what they do not have, and one Owner must always remain.

The web app receives the permission list to hide buttons. That is convenience only; the server decides.

## Audit

Written in the same transaction as the change: tenant, actor type (user, AI chat, MCP, API key, automation, platform admin, system), the person on whose behalf, client name, action, record, old and new values per field, reason or approval, request id, IP, and a hash chained to the previous event of that tenant.

- Insert only for every runtime role.
- Every record screen has an Activity panel; Settings has a searchable log with export.
- A nightly job verifies the hash chain and stores a daily checkpoint outside the database.
- Reads of sensitive data (salary, bank details, exports, platform admin views) are logged too.
- A hash chain shows tampering; it does not stop someone with the database superuser password. Keep that password offline and ship checkpoints off the server.

## Data protection

- TLS everywhere outside the host; full-disk encryption on the server.
- Secrets in Railway service variables, never in images or git. Tenant credentials (SMTP, gateway, government API) encrypted per row with envelope encryption and never returned to the browser.
- Uploads: size and type limits, content sniffing, malware scan (ClamAV profile), served from a separate path with `Content-Disposition`.
- Per-tenant export, deletion workflow with a waiting period, retention rules for statutory records.
- India: DPDP Rules main obligations apply from 13 May 2027; CERT-In requires incident reporting within 6 hours. Prepare notices, consent records and an incident runbook before launch, and have a lawyer review them.

## Application protections

| Threat | Control |
| --- | --- |
| SQL injection | Parameterised queries only; no SQL from users or models |
| Cross-site scripting | React escaping, sanitised rich text, strict Content Security Policy |
| Request forgery | Same-site cookies, origin check, token on state changes |
| Server-side request forgery | Outbound webhooks and URL fetches go through an allow/deny filter that blocks private ranges |
| Template injection | Tenant templates use sandboxed Liquid with no file or network access |
| Spreadsheet formula injection | Escape leading `= + - @` in exports |
| Brute force and abuse | Rate limits by IP, user and tenant; sign-up throttling; daily email limits |
| Dependency attacks | Lockfile, release-age delay, automated advisories, image scanning, SBOM |
| Insider (platform) | Separate app, passkeys, reasons, expiry, tenant-visible log |
| Prompt injection | See `08-ai-first.md` |

## Before public launch

Independent penetration test, restore drill, incident runbook rehearsal, privacy policy and terms reviewed, and a published security contact.
