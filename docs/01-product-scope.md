# 01. Product scope

## The product in one line

An ERP a business owner can run without training, where asking is as good as clicking.

## Users

| Persona | Comes to | Must feel |
| --- | --- | --- |
| Owner | See cash, sales, profit, what needs a decision | "I know where I stand in 10 seconds" |
| Sales person | Quote, order, follow up | "A quote takes under a minute" |
| Store keeper | Receive, deliver, count | "Scan, confirm, done" |
| Purchase person | Reorder, receive bills | "The system tells me what to buy" |
| Accountant | Reconcile, close, file returns | "The books are right and traceable" |
| Platform operator (you) | Support and run all tenants | "I can fix anything without touching the database" |

## In scope

- Web application (desktop and tablet first, usable on phone browsers). Platform admin web app. Customer and supplier portal.
- Selling, buying, pricing and offers, stock, accounting, tax, payments, CRM, support, projects, point of sale, manufacturing, quality, subcontracting, assets, HR, payroll, reports and dashboards, automation, custom fields, print templates, imports and exports.
- AI chat in the product, MCP access for outside AI apps, document capture.
- Self sign-up, free of charge, roughly 1,000 businesses.

## Out of scope for now

- Native desktop and mobile apps.
- Paid plans and billing of tenants.
- Holding or moving tenants' customer money. Payments go to the tenant's own bank or gateway.
- A mail server inside the stack.
- Third-party app marketplace and tenant-written server code.

## Not copied from ERPNext

| ERPNext concept | Here |
| --- | --- |
| Bench, site, app installation | One platform; modules are switched on per tenant |
| DocType builder that creates tables | Fixed, typed tables plus custom fields |
| Server scripts and client scripts | Rule builder with safe expressions |
| Many near-duplicate masters | Merged records (see `05-data-model.md`) |
| Submit, Amend, Cancel wording | Confirm, Correct and reissue, Cancel |

## Principles

1. Accuracy before convenience. Ledgers balance or nothing is saved.
2. One action, every surface. Screens, API, chat and MCP run the same code.
3. Show less, reveal on demand. Advanced fields stay folded.
4. Safe defaults. A new business can invoice without configuring accounts.
5. Everything is traceable: who, when, from where, what changed.
6. Country rules plug in. The core never mentions a specific tax.

## Quality targets

| Area | Target | How measured |
| --- | --- | --- |
| Time from sign-up to first invoice | Under 15 minutes for a first-time user | Product analytics funnel, 5 user tests |
| Form open and save | p95 under 300 ms on the server | Traces |
| List of 100,000 rows, filtered | p95 under 500 ms | k6 on seeded data |
| Posting a 50-line invoice | p95 under 800 ms | k6 |
| First chat token | p95 under 2 s | Traces (depends on the model provider) |
| Availability | 99.9% monthly | Uptime monitor |
| Data loss / recovery | At most 5 minutes / restore within 1 hour | Monthly restore drill |
| Accessibility | WCAG 2.2 AA | Automated and manual checks |

A single database instance cannot promise 99.9% through a hardware failure. Add a standby database before promising it to customers.

## Load assumption

1,000 tenants, 10 users each, 100 documents per tenant per day: about 100,000 documents a day, around 1.2 per second on average and perhaps 25 per second at peak. This is a modest load for one well-tuned PostgreSQL. The real risks are a few very large tenants and heavy reports, which is why quotas and read replicas are in the design.
