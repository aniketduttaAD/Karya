# 03. Repository structure

```text
erp/
├── apps/
│   ├── server/                      one image, many entry points
│   │   └── src/
│   │       ├── main.api.ts  main.ai.ts  main.admin.ts
│   │       ├── main.worker.ts  main.scheduler.ts  main.migrate.ts
│   │       ├── kernel/              shared machinery, no business rules
│   │       │   ├── actions/         registry, bus, pipeline steps
│   │       │   ├── tenancy/         context, UnitOfWork, row security session
│   │       │   ├── access/          permission resolution, field policies
│   │       │   ├── audit/           event writer, hash chain
│   │       │   ├── outbox/          writer, relay
│   │       │   ├── jobs/            queues, dispatcher, job type registry
│   │       │   ├── http/            filters, interceptors, pagination
│   │       │   └── observability/   logger, tracing, health
│   │       ├── modules/
│   │       │   ├── identity/  organisation/  parties/  catalogue/  pricing/  tax/
│   │       │   ├── accounting/  stock/  sales/  purchasing/  payments/
│   │       │   ├── documents/  communications/  ai/  reporting/  platform/
│   │       │   ├── crm/  support/  projects/  pos/  manufacturing/  quality/
│   │       │   ├── assets/  hr/  payroll/  automation/  imports/
│   │       │   └── country/in/      India pack
│   │       └── composition/         wires modules into each entry point
│   ├── web/                         tenant application
│   │   └── src/
│   │       ├── app/                 providers, router, shell
│   │       ├── routes/              file routes, thin: compose features
│   │       ├── features/            one folder per module (sales/, stock/ ...)
│   │       │   └── sales/invoice/{components,hooks,queries,columns,schema.ts,tour.ts,faq.md}
│   │       ├── shared/              layout, data table, form kit, command menu, assistant panel
│   │       └── lib/                 api client, money format, permissions
│   └── admin/                       platform admin application, same conventions
├── packages/
│   ├── contracts/                   Zod schemas, action names, error codes (browser and server)
│   ├── money/                       Money, Rate, Qty, rounding
│   ├── ui/                          design tokens and components
│   ├── db/                          Drizzle schema, SQL migrations, seed data
│   ├── emails/                      React Email system templates
│   ├── test-kit/                    factories, tenant fixtures, golden cases
│   └── config/                      tsconfig, eslint, prettier, boundaries
├── e2e/                             Playwright journeys
├── load/                            k6 scripts
├── deploy/                          Dockerfile, Caddy, database image
├── .railway/                        the Railway project as code
├── docs/                            this plan, plus decision records in docs/adr/
├── CLAUDE.md  turbo.json  pnpm-workspace.yaml  package.json
```

## Inside one server module

```text
modules/sales/
├── public.ts                  the only file other modules may import
├── sales.module.ts            Nest wiring
├── domain/
│   ├── sales-invoice.ts       aggregate: states, invariants
│   ├── posting-rules.ts       invoice -> ledger lines (pure)
│   ├── events.ts
│   └── ports.ts               interfaces the module needs from outside
├── actions/
│   ├── invoice.create-draft.ts
│   ├── invoice.confirm.ts
│   ├── invoice.cancel.ts
│   └── invoice.list.ts
├── infra/
│   ├── invoice.repository.ts
│   └── outstanding.query.ts
├── interfaces/
│   ├── invoice.controller.ts  generated or a few lines per action
│   └── consumers.ts           outbox event handlers
├── jobs/
└── tests/
```

## Dependency rules (enforced by `eslint-plugin-boundaries` in CI)

| From | May import |
| --- | --- |
| `domain` | `domain` of the same module, `packages/money`, `packages/contracts` |
| `actions` | own `domain`, `ports`, `kernel`, other modules' `public.ts` |
| `infra` | own `domain`, `packages/db`, `kernel` |
| `interfaces` | own `actions`, `packages/contracts` |
| `kernel` | packages only, never a module |
| `web`, `admin` | `contracts`, `money`, `ui`; never server code |

## Module dependency direction

```text
identity → organisation → parties, catalogue → pricing, tax
        → accounting, stock → sales, purchasing, payments → everything else
```

A lower module never imports a higher one. When it needs to react, it listens to an event. Example: `accounting` does not know about `sales`; `sales` calls `accounting.post()` with ledger lines it built.

## Naming

| Thing | Rule | Example |
| --- | --- | --- |
| Files | kebab-case with role suffix | `invoice.repository.ts` |
| Tables and columns | snake_case, singular table | `sales_invoice.grand_total` |
| Actions and permissions | `module.resource.verb` | `sales.invoice.confirm` |
| Events | past tense | `sales.invoice.posted` |
| Routes | plural nouns | `/api/v1/sales/invoices` |
| Branches and commits | trunk based, Conventional Commits | `feat(stock): batch expiry block` |
