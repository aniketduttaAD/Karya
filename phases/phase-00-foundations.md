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
- [ ] Fresh clone to running stack on a clean machine using only documented steps
- [x] Schema safety tests pass on PostgreSQL 18
- [ ] On Linux with Podman: 3 `api` replicas all receive traffic, log rotation works, admin IP allow list sees real client addresses, stack returns after a reboot
- [x] A restore from the first backup succeeds

## Status (2026-12-08)

Open before phase 01:

- CI passes on GitHub, including the OpenAPI gate and the server image scan. The web, PostgreSQL and PgBouncer images are not scanned.
- Fresh clone was run from a clean copy on the development Mac, with cached image layers, not on a clean machine.
- Podman: replicas and restart pass in the macOS VM. `max-size` is applied; `max-file` is not. The admin IP allow list needs a real Linux server.

Left for later phases on purpose: rate limit and data scope steps (01), due-task dispatcher loop (01), Drizzle schema (first module that needs it).
