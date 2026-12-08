# 14. Sign-up, platform admin, jobs and email

## Self sign-up

Email or Google → verify → business name, country, currency, business type → tenant, company, fiscal year, chart, taxes, numbering, roles and scheduled tasks created by one idempotent provisioning job (progress shown) → first-run checklist: add logo, add or import items, add a customer, send first invoice, invite team, turn on AI. Target under 15 minutes. Protect with email verification, rate limits and bot checks.

Tenant lifecycle: active → suspended (abuse; read-only export still possible) → closing (30-day wait, export offered) → closed (data removed except what law requires kept).

## Platform admin

Separate app, hostname, service, database role and staff accounts with passkeys.

| Role | Can |
| --- | --- |
| Super admin | Everything below plus danger actions and staff |
| Support | View, and act with reason |
| Operations | Jobs, email, system health, flags |
| Content | Help articles, tours, templates |

Functions: search tenants and users; modules, limits, suspension; AI policy and kill switch; view or act inside a tenant; run, retry or pause jobs; email deliverability and suppression; announcements; feature flags; export and deletion; usage and cost by tenant.

Even a super admin cannot edit or delete posted ledger or audit rows. Corrections go through normal reversing documents.

## Scheduled jobs

PostgreSQL is the source of truth. Job types are code; `scheduled_task` holds each tenant's schedule; `job_run` holds history. One dispatcher wakes each minute, claims due rows with `FOR UPDATE SKIP LOCKED`, inserts a run with a deterministic period key (so it cannot be created twice), computes the next time in the tenant's time zone with jitter, and publishes through the outbox. Do not create one queue cron per tenant.

| Queue | Work | Priority |
| --- | --- | --- |
| `urgent` | Payment webhooks, password mail | Highest |
| `default` | Notifications, webhooks out, small updates | Normal |
| `email` | Rendering and sending | Normal, rate limited |
| `heavy` | Imports, exports, large reports, PDF batches | Capped per tenant |
| `ledger` | Reposting, period close | One at a time per company |

Fairness: BullMQ's per-group fairness is a paid feature, so the dispatcher releases work tenant by tenant with a per-tenant limit on running heavy jobs.

| Frequency | Jobs |
| --- | --- |
| 1 min | Dispatcher, outbox relay, email sweeper |
| 5–15 min | Webhook retries, alerts, pending payment checks, stock reposting, inbound mail |
| Hourly | SLA timers, bank matching rules |
| Daily | Overdue statuses, reorder suggestions, reminders, recurring invoices, depreciation, scheduled reports, ledger and stock checks, daily brief |
| Weekly | Stock audit, exchange rates review |
| Monthly | Deferred revenue and expense |
| Platform | Partitions ahead, session cleanup, log retention, backup verification |

Every job: idempotent, tenant context set, timeout, retries with backoff, dead-letter list visible in admin, and catch-up rules after downtime (run once, not once per missed period, except accounting schedules).

## Email

```mermaid
flowchart LR
  A[Business change] --> T[(email_message saved in same transaction)]
  T --> R[Relay] --> Q[email queue] --> W[Worker: recheck, render, attach PDF] --> P[SES or tenant mailbox]
  P --> CB[Delivery and bounce callbacks] --> T
```

- Sending options per tenant: platform address with the tenant's name as sender, tenant's verified domain, or tenant's Google/Microsoft/SMTP account.
- System mail uses React Email; tenant mail uses sandboxed LiquidJS templates with preview and test send.
- Before sending: still needed? (invoice not paid or cancelled), address not suppressed, tenant within daily limit.
- States: queued, sending, sent, delivered, bounced, failed, blocked, cancelled. A sweeper re-queues stuck rows. A rare duplicate is possible; use the message id with providers that support it.
- SPF, DKIM, DMARC set up for sending domains; one-click unsubscribe on non-transactional mail.
- Amazon SES starts in a sandbox; request production access early. Use Mailpit for testing; Railway blocks outbound SMTP below the Pro plan.

## Notifications

In-app (server-sent events) and email, per-user preferences, digest option. Web push and WhatsApp or SMS adapters can be added behind the same port.
