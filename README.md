# ERP build plan

A single multi-tenant, web-based, AI-first ERP. One codebase, one database, one `podman compose up`.

## How to use this plan

1. Read `docs/01` to `docs/04` once. They set rules that every later file assumes.
2. Build in the order of `phases/`. Do not start a phase until the previous phase's exit checks pass.
3. While building a feature, open its module file in `docs/` and its phase file side by side.
4. Keep `CLAUDE.md` at the repository root so AI coding tools follow the same rules.

## Map

| File | What it settles |
| --- | --- |
| `docs/01-product-scope.md` | Who it is for, what is in and out, quality targets |
| `docs/02-architecture.md` | System design, processes, request and posting flows, stack |
| `docs/03-repository-structure.md` | Folder layout, package rules, naming |
| `docs/04-engineering-standards.md` | Design patterns, coding rules, errors, definition of done |
| `docs/05-data-model.md` | Tables per module, tenancy, ledgers, migrations |
| `docs/06-security-and-access.md` | Isolation, roles, audit, threats |
| `docs/07-actions-and-api.md` | The action registry, REST, webhooks |
| `docs/08-ai-first.md` | Chat, MCP, approvals, document capture, safety, cost |
| `docs/09-design-system.md` | Visual language, components, writing, accessibility |
| `docs/10-screens-and-layouts.md` | Navigation and screen layouts |
| `docs/11-sales-buying-pricing.md` | Selling, buying, pricing, tax, payments |
| `docs/12-stock-and-accounting.md` | Stock engine, valuation, books, India pack |
| `docs/13-other-modules.md` | CRM, support, projects, POS, manufacturing, assets, HR, payroll, analytics |
| `docs/14-signup-admin-jobs-email.md` | Onboarding, platform admin, scheduled jobs, email |
| `docs/15-testing-and-quality.md` | Test layers, accuracy proof, quality gates |
| `docs/16-deployment-and-operations.md` | Compose, releases, backups, monitoring, incidents |
| `phases/` | Build order: 15 phases with tasks, wiring and exit checks |
| `schema/` | Runnable core SQL and its safety tests |
| `deploy/` | Compose file, Dockerfile, proxy, setup and backup files |

## Build order at a glance

| Phase | Outcome |
| --- | --- |
| 00 | Repository, CI, compose stack, kernel skeleton |
| 01 | Sign-up, tenants, roles, audit |
| 02 | AI core: chat and MCP running on the action registry |
| 03 | Customers, suppliers, items, prices, offers, tax engine |
| 04 | Accounting and stock ledger engines |
| 05 | Quote to cash, PDFs, email, customer payments |
| 06 | Purchase to pay, bill capture by AI |
| 07 | Complete stock: batches, serials, counts, reorder |
| 08 | Complete books and the India compliance pack |
| 09 | Onboarding polish, admin panel, hardening, **public launch** |
| 10 | CRM, support, projects, customer portal |
| 11 | Point of sale |
| 12 | Manufacturing, quality, subcontracting |
| 13 | Assets, HR and payroll |
| 14 | Analytics, automation, customisation, ERPNext migration |

AI starts in phase 02, before the first business module, so each later module ships with its AI tools on the same day.

## Backend and frontend per phase

Each phase builds both, one thin slice at a time: migration → backend domain and action → frontend screen → AI tool → test. There is no separate backend or frontend stage.

| Phase | Backend: `apps/server/src` (`modules/` from 01) | Frontend: `apps/web` |
| --- | --- | --- |
| 00 | kernel, entry points, `packages/money` | shell, tokens, DataTable and form proof, `/docs/` |
| 01 | identity, platform, communications | sign-up, users, roles, activity log; admin app |
| 02 | ai (chat, MCP) | assistant panel, approval cards, AI settings |
| 03 | organisation, parties, catalogue, pricing, tax, imports | masters screens, offer builder, search |
| 04 | accounting, stock | chart of accounts, journal, stock entry, ledgers |
| 05 | sales, payments, documents | document form, lists, statements, payment settings |
| 06 | purchasing | purchase screens, bill inbox, payables |
| 07 | stock | warehouse, count sheets, trace |
| 08 | accounting, country/in | reconciliation, close, statements, tax workbench |
| 09 | platform | marketing page, help centre, tours, polish |
| 10 | crm, support, projects | pipeline, tickets, project board, portal |
| 11 | pos | offline POS page |
| 12 | manufacturing, quality | BOM tree, plan board, job cards |
| 13 | assets, hr, payroll | self-service, payroll review, asset register |
| 14 | reporting, automation, imports | dashboard and rule builders, migration wizard |

## What is and is not proven

- `schema/` runs and its isolation and ledger tests pass (checked on PostgreSQL 16 with a stand-in for `uuidv7`; production target is 18, so rerun `schema/run_tests.sh` there in phase 00).
- `deploy/compose.yaml` is syntax-checked only. It cannot start until phase 00 creates the application code it builds.
- Sizing, timing and performance numbers are targets and assumptions, to be measured.
- Manufacturing, payroll, assets and projects are specified at feature level. Read the corresponding ERPNext source again before building each.

## Decisions that differ from the earlier knowledge document

- Web only. The desktop (Tauri), mobile (Expo) and PowerSync parts are removed.
- Point of sale works offline inside the browser (installable web page), not a native app.
- TypeScript 7 for type checking, TypeScript 6 kept beside it for tools that still need the old compiler API.

## Licensing rule

ERPNext, HRMS and India Compliance are GPL v3 and Frappe CRM is AGPL v3. Reproduce behaviour in your own code. Never copy their source or doctype files into a closed product.

## Run it locally

```bash
cd deploy && ./setup.sh        # then set DOMAIN=localhost, ADMIN_ALLOW_IPS=0.0.0.0/0, PG_SHARED_BUFFERS=256MB in .env
COMPOSE_FILE=compose.yaml:compose.demo.yaml podman compose --profile dev up -d --build
```

Open `http://app.localhost:8080/` and create an account. Emails land in Mailpit at `http://localhost:8025/`. API client: `/docs/`.

For the admin site, turn on two-step sign-in for your account, then:

```bash
podman compose exec admin-api node dist/main.admin.js create-superadmin you@example.com
```

and open `http://admin.localhost:8080/`. The demo override is plain HTTP: never use it with real data.

## Run the tests

```bash
pnpm install && pnpm check
```

Database and queue tests are skipped unless `TEST_DB_PORT`, `TEST_DB_PASSWORD` and `TEST_VALKEY_PORT` point at a PostgreSQL built from `deploy/postgres` and a Valkey. `.github/workflows/ci.yaml` shows the exact commands.
