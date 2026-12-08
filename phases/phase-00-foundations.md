# Phase 00. Foundations

**Goal:** A repository where a trivial action travels through every layer, and the whole stack starts with one command.

**Needs:** Nothing.

## Database

- [x] Migration runner; apply `schema/001_core.sql`; run `schema/run_tests.sh` on PostgreSQL 18
- [x] `job_run`, `outbox`, `idempotency_key`, `audit_event` in use
- [x] Narrow cross-tenant functions for the outbox relay and dispatcher (return ids only), with tests

## Backend (`apps/server`)

- [x] pnpm workspace, Turborepo, TypeScript 6 and 7 side by side, ESLint boundaries, Prettier
- [x] Entry points: api, ai, admin, worker, scheduler, migrate
- [x] Kernel: `defineAction`, registry, pipeline, `UnitOfWork`, audit writer, outbox relay, queues, problem-details errors, health, logging, tracing
- [x] `packages/money` with property tests

## Frontend (`apps/web`; admin screens in `apps/admin`)

- [x] Scalar API client at `/docs/` reading the generated OpenAPI spec (`docs/07`)

- [x] Vite app, router, query client, design tokens, AppShell, one DataTable and form proof
- [x] Component stories and accessibility checks

## AI

- [x] Registry already carries `description`, `risk` and `ai` fields for every action

## Wiring

- [x] Put the files from `deploy/` in place; `setup.sh` then `podman compose up` brings everything up
- [x] CI: fail on any action or route missing from the OpenAPI spec
- [x] CI: check, test against real PostgreSQL and Valkey, build images, scan

## Exit checks

All must pass before the next phase starts. The definition of done in `docs/04-engineering-standards.md` applies to every item above.

- [x] The demo action can be run from the Scalar client
- [x] A demo action works from a screen, from REST and from a unit test, and writes audit and outbox
- [x] Fresh clone to running stack on a clean machine using only documented steps
- [x] Schema safety tests pass on PostgreSQL 18
- [x] On Linux with Podman: 3 `api` replicas all receive traffic, log rotation works, admin IP allow list sees real client addresses, stack returns after a reboot
- [x] A restore from the first backup succeeds

## Status (2026-12-08): complete

**Later the same day the deployment target changed to Railway** (`docs/adr/0002-railway.md`). The Podman and Compose items above record how this phase was proven; current deployment is `docs/16`.

Verified on an empty rootful Podman 6.2.1 VM: documented steps from nothing, 3 `api` replicas all served requests, the admin allow list let through the listed client address and refused another, container logs stayed under the size limit, and the stack returned after a reboot.

Re-checked after phase 01, on a clean copy with new volumes: stack up, all 3 `api` replicas served requests, both API clients sent a request, a backup restored with matching row counts, `pnpm check` and schema tests passed.

Notes:

- The demo `ping` action now lives in test fixtures. Screens and the API client are proven with real actions.
- The allow list, log rotation and reboot checks were not repeated after phase 01.
- Podman ignores the compose `max-file` log option; `max-size` is enforced.
- Not run on a physical or cloud Linux server. Repeat the allow-list check on the real server.
- The CI scans of the web, PostgreSQL and PgBouncer images have not run yet (not pushed).

Left for later phases on purpose: data scope step (first module with scoped records), Drizzle schema (first module that needs it), module dependency direction in lint (second module).
