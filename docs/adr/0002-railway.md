# ADR 0002. Deploy on Railway from GitHub

Date: 2026-12-08. Status: accepted.

## Decision

The owner does not want containers run on their own machine and tests on the hosted copy. Railway, deploying from GitHub, replaces the single-server Podman Compose stack. The project is defined in `.railway/railway.ts`.

## Consequences

- No Podman or Compose in daily work. Database and queue tests run in CI.
- No PgBouncer, SeaweedFS or pgBackRest. Backups are Railway volume backups plus, before launch, an off-site dump.
- Mail goes to a password-protected test inbox until a provider is chosen.
- The admin site is its own public domain behind an address allow list and two-step sign-in.
- One replica per service while testing.
- The Compose files stay in `deploy/`, unmaintained.
