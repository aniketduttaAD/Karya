# 16. Deployment and operations

The product runs on **Railway**, deployed from **GitHub**. Nothing needs to run on a developer's machine.

## Release flow

1. Push to `main` on GitHub.
2. GitHub Actions checks, tests against PostgreSQL and Valkey, builds and scans the images.
3. Railway deploys only after CI passes (`checkSuites`).
4. `scheduler` runs the migrations before its new version starts. Migrations are backward compatible.
5. Roll back from the Railway dashboard (redeploy the previous deployment). No database rollback is needed.

## Services (`.railway/railway.ts`)

| Service | Public | Data | Job |
| --- | --- | --- | --- |
| `web` | yes | | App files, proxies `/api` and `/.well-known` to `api`, `/api/chat` and `/mcp` to `ai` |
| `admin-web` | yes, address allow list | | Admin files, proxies `/api` to `admin-api` |
| `api`, `admin-api` | no | | HTTP API |
| `ai` | no | | Assistant chat and the MCP server |
| `worker` | no | | All queues |
| `scheduler` | no | | Migrations, outbox relay, due tasks |
| `postgres` | no | volume | PostgreSQL 18 with pgvector, built from `deploy/postgres` |
| `valkey` | no | volume | Queues, cache, rate limits |
| `mailpit` | yes, password | | Test inbox (see Email) |

Added when a phase first needs them: `ai` (02), PDF rendering and file storage in a Railway bucket (05).

## First install

Done once, from a checkout with the Railway CLI signed in. Nothing is built locally.

```bash
railway init --name karya-erp
```

```bash
railway config apply
```

Then set the secrets (see below), give `web`, `admin-web` and `mailpit` a domain (ports 8080, 8080, 8025), and redeploy.

| Variable | Service | Value |
| --- | --- | --- |
| `POSTGRES_PASSWORD`, `DB_OWNER_PASSWORD`, `DB_APP_PASSWORD`, `DB_AUTH_PASSWORD`, `DB_ADMIN_PASSWORD` | `postgres` | random hex |
| `VALKEY_PASSWORD` | `valkey` | random hex |
| `APP_KEY` | `api` | random hex, 32 bytes or more |
| `GEMINI_API_KEY` | `ai` | key from Google AI Studio; without it chat says it is not set up |
| `MP_UI_AUTH` | `mailpit` | `name:password` |
| `ALLOW_IPS` | `admin-web` | space separated addresses or ranges; `0.0.0.0/0 ::/0` allows all |

Deploy on push needs the Railway GitHub app on the repository owner's account: install it (dashboard, any service, Settings, Source, connect the repository), then run `railway config apply` so Railway waits for CI. Without it, a push does not deploy.

Database passwords are read only when the volume is first created. Changing one later means changing the role in the database too. Keep an offline copy of `APP_KEY`.

## First super admin

Sign up in the app and turn on two-step sign-in. Register an SSH key with Railway once (`railway ssh keys add`), then:

```bash
railway ssh --service admin-api -- node dist/main.admin.js create-superadmin you@example.com
```

## Email

Railway blocks outbound SMTP below the Pro plan. For testing, every mail goes to `mailpit`; open its domain and sign in with `MP_UI_AUTH`. Anyone who can read that inbox can take over any account, so keep it private and never use it with real users. Before launch, send through a provider (SMTP on the Pro plan, or its HTTPS API) and delete `mailpit`.

## Backups

- Turn on Railway volume backups for `postgres` (dashboard, service, Backups): daily and weekly.
- Before launch, also copy an encrypted logical dump outside Railway on a schedule, and restore it once as a drill. A backup never restored is a guess.
- Point-in-time recovery (pgBackRest) is not set up on Railway.

## Monitoring and alerts

Alert on: site down, error rate, p95 latency, database connections and disk, queue age, failed jobs, email bounce rate, nightly ledger check failure, backup failure, AI spend. Alerts go somewhere outside Railway (email and phone).

## Runbooks to write before launch

Site down · database full · restore · leaked key rotation · tenant reports seeing wrong data (treat as security incident) · email blocked · payment webhooks failing · model provider outage · CERT-In and customer notification.

## Environments

CI (throwaway) → Railway `production`, used for testing until launch. Add a Railway `staging` environment before real customers. Never copy real tenant data to a laptop.

## Self-hosting with Compose (not maintained)

`deploy/compose.yaml` was proven in phase 00 and 01. It is kept as an option and is no longer exercised; CI still builds the same images.
