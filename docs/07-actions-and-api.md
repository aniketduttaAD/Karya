# 07. Actions and API

## One definition, five surfaces

```mermaid
flowchart LR
  D[Action definition] --> R[REST route]
  D --> O[OpenAPI entry and typed web client]
  D --> C[Chat tool]
  D --> M[MCP tool]
  D --> P[Permission catalogue]
```

## Risk levels

| Level | Meaning | Screen | AI chat | Outside AI (MCP) |
| --- | --- | --- | --- | --- |
| `read` | Changes nothing | Runs | Runs | Runs |
| `draft` | Creates or edits drafts and masters, reversible | Runs | Runs, shown to user | Runs if allowed |
| `commit` | Money, stock, sending to others, cancelling | Confirm dialog | Approval card | Queued for approval inside the ERP |
| `restricted` | Users, roles, deletion, secrets, period locks | Re-authentication | Never exposed | Never exposed |

## Pipeline

```text
rate limit → authenticate → build context → validate input → authorise
→ data scope → idempotency → unit of work { handler → audit → outbox } → map output through field policies
```

Handlers contain only business steps. Everything else is shared, so it cannot be forgotten.

## REST conventions

- Base `/api/v1`. Cookies for the web app, API keys or OAuth tokens for integrations.
- `GET /sales/invoices?filter=...&sort=-posting_date&cursor=...&limit=50`
- `POST /sales/invoices` (draft), `PATCH /sales/invoices/{id}` with `If-Match: version`
- `POST /sales/invoices/{id}/actions/confirm` with `Idempotency-Key`
- `POST /sales/invoices/{id}/actions/confirm?preview=true` returns effects without saving
- Errors as problem details (see `04`). Money as strings.
- Long work returns `202` with a job id; progress over server-sent events.

## Filtering

A small typed filter language (field, operator, value, and/or) compiled to parameterised SQL against an allow list of fields per list. The same filter object is used by screens, saved views, reports and AI.

## API reference and test client (Scalar)

- OpenAPI 3.1 is generated from the action registry, so a new action appears in the client with no manual step. Hand-written routes (auth, webhooks in, chat) register their Zod schemas into the same document.
- Specs: `/api/v1/openapi.json` (api, including the HTTP routes of ai) and the admin API's own spec on the admin host.
- Client: `@scalar/api-reference`, bundled as a second page of `apps/web` at `/docs/` (and of `apps/admin`). No CDN, because the content security policy allows only our own origin. Turn off Scalar's external proxy, fonts and telemetry.
- Requests use the signed-in session or an API key typed by the user. The spec needs a signed-in user. Production offers no pre-filled credentials.
- CI fails when a registered action or HTTP route is missing from the spec, or when the committed `openapi.json` differs from the generated one.

## Webhooks out

Tenant registers URL and events. Delivery from the outbox with an HMAC signature, timestamp, event id, retries with backoff for 24 hours, automatic disabling after repeated failure, and a delivery log with resend.

## Webhooks in

`/hooks/{provider}/{token}`: verify signature, store the raw event keyed by provider event id, answer 200 quickly, process in the `urgent` queue.

## Versioning

Additive changes stay in `v1`. Breaking changes get `v2` for the affected resource with a published removal date. Action names are stable; they are part of the MCP contract.
