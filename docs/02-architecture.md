# 02. System architecture

## Shape

A modular monolith: one TypeScript codebase and one server image, started as several processes. No microservices. Modules have hard boundaries so one can be split out later if measurements demand it.

```mermaid
flowchart TB
  B[Browser: web app, admin app, portal] --> C[Railway HTTPS edge, then Caddy: static files, routing]
  X[Outside AI apps via MCP] --> C
  W[Gateway and email webhooks] --> C
  C --> API[api]
  C --> AI[ai: chat and MCP]
  C --> ADM[admin-api]
  API --> PG[(PostgreSQL 18)]
  AI --> PG
  ADM --> PG
  API --> V[(Valkey)]
  PG -- outbox --> REL[scheduler: relay and dispatcher] --> V
  V --> WK[workers: urgent, default, email, heavy, ledger]
  WK --> PG
  WK --> S3[(Object storage: Railway bucket)]
  WK --> PDF[Gotenberg PDF]
  WK --> EXT[SMTP, gateways, government APIs]
  AI --> LLM[Model provider]
```

## Processes

All from the same image.

| Service | Entry | Job | Scale by |
| --- | --- | --- | --- |
| `api` | `main.api.ts` | Web app requests, auth, webhooks in | Replicas |
| `ai` | `main.ai.ts` | Chat streaming, MCP server | Replicas |
| `admin-api` | `main.admin.ts` | Platform admin, separate DB role and logins | One |
| `scheduler` | `main.scheduler.ts` | Outbox relay, due-task dispatcher | One active (advisory lock) |
| `worker` | `main.worker.ts --queues=...` | Background jobs | Replicas per queue |
| `migrate` | `main.migrate.ts` | Applies migrations before `scheduler` starts | One shot |

## Layers inside the server

```text
interfaces   HTTP controllers, MCP tools, chat tools, job processors   (thin adapters)
   |
actions      one use case each: authorise, validate, transact, audit   (the only way to change data)
   |
domain       entities, value objects, engines: pricing, tax, posting, valuation   (pure, no I/O)
   |
infra        repositories, mail, storage, gateways, model providers    (implements domain ports)
```

Dependencies point downwards only. `domain` imports nothing from NestJS, Drizzle or the network, so the money logic is testable in milliseconds.

## Request flow

1. Caddy terminates TLS and forwards to `api`.
2. Middleware resolves session → user → membership → tenant. The tenant comes from the session, never from a request body or header the client can choose freely.
3. The controller validates input with the action's Zod schema and calls the action bus.
4. The action bus runs the pipeline: rate limit → permission → idempotency → unit of work → handler → audit → outbox → commit.
5. The unit of work opens a transaction and runs `set_config('app.tenant_id', ..., true)` and `set_config('app.user_id', ..., true)`, so row security applies.
6. The response is mapped through field policies, so hidden fields never leave the server.

## Posting flow (confirming a sales invoice with stock)

```mermaid
sequenceDiagram
  participant U as User or AI approval
  participant A as sales.invoice.confirm
  participant E as Engines (pure)
  participant DB as PostgreSQL
  U->>A: invoice id, version, idempotency key
  A->>DB: lock draft, lock stock balance rows (sorted order)
  A->>E: reprice check, taxes, totals
  A->>E: valuation, then ledger lines
  A->>DB: number, invoice posted, stock ledger, valuation, GL, payment ledger, audit, outbox
  DB-->>A: commit (balance trigger checks debits = credits)
  A-->>U: posted invoice
  Note over DB: workers later render PDF, send email, update summaries
```

Rules: money and stock effects are synchronous in one transaction. Everything a user can wait for is asynchronous through the outbox. Locks are always taken in the same order (document, number series, stock balances sorted by item and warehouse) to avoid deadlocks.

## Technology

| Concern | Choice | Reason |
| --- | --- | --- |
| Language | TypeScript, strict | One language for browser and server |
| Runtime | Node.js 26 LTS | Long support window |
| Server | NestJS 12 on Fastify 5 | Module structure and dependency injection; fast HTTP |
| Contracts | Zod 4, OpenAPI 3.1 generated from it | One schema for forms, API and AI tools |
| Database | PostgreSQL 18 | Row security, partitioning, JSONB, `uuidv7()` |
| Data access | Drizzle, hand-written SQL for ledgers | Typed, close to SQL |
| Pooling | In-process pools; PgBouncer when connections run short | Safe with transaction-local settings |
| Cache and queues | Valkey 9, BullMQ | Jobs, rate limits, cache |
| Files | S3 API: a Railway bucket | No storage server to run |
| PDF | Gotenberg | HTML to PDF in its own container |
| Auth | Better Auth with own permission tables | Passwords, MFA, passkeys, SSO, OAuth for MCP |
| Web | React 19, Vite 8, TanStack Router, Query, Table | Fast single-page app with typed routes |
| UI | Tailwind 4, shadcn/ui, React Hook Form | Owned components, consistent |
| AI | AI SDK 7, `@modelcontextprotocol/server` 2 | Tool calling with approvals; standard MCP |
| Hosting | Railway, deployed from GitHub | No server to run; TLS at the edge |
| Proxy | Caddy 2 | Serves the apps, proxies the API on one origin |
| Build | pnpm 12, Turborepo | Cached monorepo builds |
| Tests | Vitest, fast-check, Playwright, k6 | Unit, property, end to end, load |
| Telemetry | OpenTelemetry, Grafana, Sentry, PostHog | Traces, metrics, errors, funnels |

Pin exact versions in the lockfile and upgrade on a monthly schedule. TypeScript: install `typescript` as `npm:@typescript/typescript6` and TypeScript 7 as `@typescript/native`, because typescript-eslint cannot yet use 7.0. Avoid Nest compiler plugins; generate OpenAPI from Zod.

## Caching

| What | Where | Invalidation |
| --- | --- | --- |
| Permission set per membership | Valkey, 5 minutes | Deleted on any role or membership change |
| Tenant settings and module flags | Process memory plus Valkey | Version number in the key |
| Price and offer lookup tables | Per request only | None needed |
| Dashboard tiles | Summary tables | Updated by outbox consumers, rebuilt nightly |
| Browser | TanStack Query | Invalidated by action name after mutations |

Every cache key starts with the tenant id. Never cache a balance used to make a decision.

## Realtime

Server-sent events from `api`, fed by Valkey publish/subscribe: job progress, record changed by someone else, new approval, notification. No WebSocket server needed.

## Growing

In order, only when measurements ask: bigger Railway limits → more `api` and `worker` replicas → PgBouncer → database replica for reports and failover → partition the largest tables by tenant hash → separate analytics store. Nothing in the code assumes a single machine.
