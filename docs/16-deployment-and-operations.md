# 16. Deployment and operations

## What one `podman compose up` starts

| Service | Exposed | Persistent data |
| --- | --- | --- |
| caddy (also serves the web and admin files) | 80, 443 | certificates |
| api (3), ai, admin-api, scheduler | no | none |
| worker (default, urgent, email), worker-heavy (heavy, ledger) | no | none |
| migrate | no, exits | none |
| postgres (with pgvector and pgBackRest), pgbouncer | no | database |
| valkey | no | queue state |
| seaweedfs | no | files |
| gotenberg | no | none |
| backup | no | local repository or off-site |
| profile `dev`: mailpit · profile `observability`: otel-lgtm | local only | optional |

Nothing in the stack is a mail server. Model providers, SMTP, gateways and government APIs are outside.

## Container engine: Podman

- `podman compose` only forwards to a Compose program. Install the Docker Compose v2 binary as that program (no Docker Engine needed). Do not use `podman-compose`: the stack relies on `service_completed_successfully` and replicas.
- Production runs rootful Podman: ports 80 and 443 bind directly and Caddy sees real client addresses, which `ADMIN_ALLOW_IPS` needs. Rootless is fine for local development (publish high ports).
- Server setup: `sudo systemctl enable --now podman.socket podman-restart.service`. Run the `podman` commands below with `sudo`.
- Check `ADMIN_ALLOW_IPS` from outside the server. A client on another Podman network on the same host appears as the gateway address.
- Image names are fully qualified (`docker.io/...`). `compose.yaml` and `Dockerfile` keep their names.
- On macOS: `podman machine init` then `podman machine start`.

## First install

```bash
cd deploy
./setup.sh                         # creates secrets and .env
nano .env                          # domain, SMTP, backup bucket, AI key
podman compose build
podman compose up -d
podman compose logs -f backup      # wait for the first full backup to finish
podman compose exec admin-api node dist/main.admin.js create-superadmin you@example.com
```

DNS: `app.<domain>` and `admin.<domain>` point to the server. Restrict `admin` to your own addresses with `ADMIN_ALLOW_IPS`.

## Server

Starting guess for 1,000 tenants: 16 vCPU, 64 GB, NVMe with at least three times the expected data, in India if your customers are. Begin smaller and grow with measurements. PostgreSQL first tuning: `shared_buffers` about a quarter of memory, `effective_cache_size` about two thirds, then adjust from real load.

## Releases

1. CI builds `erp-server` and `erp-web` images tagged with the commit.
2. Deploy to staging, run smoke tests.
3. On production: take a backup point, `podman compose pull`, `podman compose up -d`. `migrate` runs first; app services wait for it.
4. Watch error rate and latency for 30 minutes.
5. Roll back by setting `VERSION` to the previous tag. Migrations are backward compatible, so no database rollback is needed.

A single server has a few seconds of interruption during an update. Zero-downtime needs rolling restarts behind health checks or two servers.

## Backups

- Continuous WAL archiving with pgBackRest to an **off-server** encrypted S3 bucket; full weekly, differential daily.
- Files: replicate the SeaweedFS bucket off-server nightly.
- Secrets: an offline copy. Without the encryption keys the backups are useless.
- Monthly restore drill onto a spare machine, timed, with ledger checks. A backup never restored is a guess.
- pgBackRest announced an end of maintenance in April 2026 and released again later in the year with new sponsors. Watch its news page; Barman is the fallback to evaluate.

## Monitoring and alerts

Alert on: site down, error rate, p95 latency, database connections and disk, replication or archive lag, queue age per queue, failed jobs, email bounce rate, nightly ledger check failure, backup failure, certificate expiry, AI spend. Alerts go somewhere outside the server (email and phone).

## Runbooks to write before launch

Server down · database full · restore to a point in time · leaked key rotation · tenant reports seeing wrong data (treat as security incident) · email blocked · payment webhooks failing · model provider outage · CERT-In and customer notification.

## Environments

Local (compose with `dev` profile) → CI (ephemeral) → staging (copy of production settings, synthetic data only) → production. Never copy real tenant data to a laptop.
