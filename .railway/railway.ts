// The Railway project. Change here, then `railway config plan` and `railway config apply`.
// Secrets are never written here: preserve() keeps the value stored in Railway.
import { defineRailway, github, image, preserve, project, service, volume } from 'railway/iac';

const source = (rootDirectory?: string) =>
  github('aniketduttaAD/Karya', {
    branch: 'main',
    checkSuites: true, // deploy only after CI passes
    ...(rootDirectory ? { rootDirectory } : {}),
  });
const dockerfile = { builder: 'DOCKERFILE' as const, dockerfilePath: 'deploy/Dockerfile' };

// Stated so an apply never clears the size and region of a volume that holds data.
const disk = { region: 'europe-west4-drams3a', sizeMB: 5000 };

export default defineRailway(() => {
  const postgres = service('postgres', {
    source: source('deploy/postgres'),
    build: { builder: 'DOCKERFILE', dockerfilePath: 'Dockerfile' },
    env: {
      POSTGRES_PASSWORD: preserve(),
      DB_OWNER_PASSWORD: preserve(),
      DB_APP_PASSWORD: preserve(),
      DB_AUTH_PASSWORD: preserve(),
      DB_ADMIN_PASSWORD: preserve(),
    },
    volumeMounts: { '/var/lib/postgresql': volume('pgdata', disk) },
  });

  const valkey = service('valkey', {
    source: image('valkey/valkey:9'),
    start:
      'sh -c \'exec valkey-server --appendonly yes --maxmemory-policy noeviction --dir /data --requirepass "$VALKEY_PASSWORD"\'',
    env: { VALKEY_PASSWORD: preserve() },
    volumeMounts: { '/data': volume('valkeydata', disk) },
  });

  // Test inbox: Railway blocks outbound SMTP below the Pro plan. It holds sign-in links, so MP_UI_AUTH is required.
  const mailpit = service('mailpit', {
    source: image('axllent/mailpit:latest'),
    env: {
      MP_UI_AUTH: preserve(),
      MP_UI_BIND_ADDR: '[::]:8025',
      MP_SMTP_BIND_ADDR: '[::]:1025',
    },
  });

  const shared = {
    NODE_ENV: 'production',
    DB_HOST: '${{postgres.RAILWAY_PRIVATE_DOMAIN}}',
    VALKEY_HOST: '${{valkey.RAILWAY_PRIVATE_DOMAIN}}',
    VALKEY_PASSWORD: '${{valkey.VALKEY_PASSWORD}}',
    OTEL_SDK_DISABLED: 'true',
  };
  const urls = {
    APP_URL: 'https://${{web.RAILWAY_PUBLIC_DOMAIN}}',
    ADMIN_URL: 'https://${{admin-web.RAILWAY_PUBLIC_DOMAIN}}',
  };
  const smtp = { SMTP_HOST: '${{mailpit.RAILWAY_PRIVATE_DOMAIN}}', SMTP_PORT: '1025' };

  const api = service('api', {
    source: source(),
    build: dockerfile,
    start: 'node dist/main.api.js',
    healthcheck: '/health/ready',
    env: {
      ...shared,
      ...urls,
      TARGET: 'server',
      PORT: '3000',
      APP_KEY: preserve(),
      DB_APP_PASSWORD: '${{postgres.DB_APP_PASSWORD}}',
      DB_AUTH_PASSWORD: '${{postgres.DB_AUTH_PASSWORD}}',
    },
  });

  const adminApi = service('admin-api', {
    source: source(),
    build: dockerfile,
    start: 'node dist/main.admin.js',
    healthcheck: '/health/ready',
    env: {
      ...shared,
      ...urls,
      TARGET: 'server',
      PORT: '3002',
      APP_KEY: '${{api.APP_KEY}}',
      DB_ADMIN_PASSWORD: '${{postgres.DB_ADMIN_PASSWORD}}',
      DB_AUTH_PASSWORD: '${{postgres.DB_AUTH_PASSWORD}}',
    },
  });

  const ai = service('ai', {
    source: source(),
    build: dockerfile,
    start: 'node dist/main.ai.js',
    healthcheck: '/health/ready',
    env: {
      ...shared,
      ...urls,
      TARGET: 'server',
      PORT: '3001',
      APP_KEY: '${{api.APP_KEY}}',
      DB_APP_PASSWORD: '${{postgres.DB_APP_PASSWORD}}',
      DB_AUTH_PASSWORD: '${{postgres.DB_AUTH_PASSWORD}}',
      GEMINI_API_KEY: preserve(),
    },
  });

  const worker = service('worker', {
    source: source(),
    build: dockerfile,
    start: 'node dist/main.worker.js --queues=urgent,default,email,heavy,ledger',
    env: { ...shared, ...urls, ...smtp, TARGET: 'server', DB_APP_PASSWORD: '${{postgres.DB_APP_PASSWORD}}' },
  });

  // Migrations run before each scheduler release; it serves no traffic, so the owner password stays off the api.
  const scheduler = service('scheduler', {
    source: source(),
    build: dockerfile,
    preDeploy: 'node dist/main.migrate.js',
    start: 'node dist/main.scheduler.js',
    env: {
      ...shared,
      TARGET: 'server',
      DB_APP_PASSWORD: '${{postgres.DB_APP_PASSWORD}}',
      DB_OWNER_PASSWORD: '${{postgres.DB_OWNER_PASSWORD}}',
    },
  });

  const site = (
    name: string,
    root: string,
    upstream: string,
    upstreamPort: string,
    allow: ReturnType<typeof preserve> | string,
  ) =>
    service(name, {
      source: source(),
      build: dockerfile,
      healthcheck: '/healthz',
      start: 'caddy run --config /etc/caddy/Caddyfile.railway --adapter caddyfile',
      env: {
        TARGET: 'web',
        PORT: '8080',
        SITE_ROOT: root,
        UPSTREAM_HOST: `\${{${upstream}.RAILWAY_PRIVATE_DOMAIN}}`,
        UPSTREAM_PORT: upstreamPort,
        ALLOW_IPS: allow,
        ...(name === 'web' ? { AI_HOST: '${{ai.RAILWAY_PRIVATE_DOMAIN}}' } : {}),
      },
    });

  return project('karya-erp', {
    resources: [
      postgres,
      valkey,
      mailpit,
      api,
      adminApi,
      ai,
      worker,
      scheduler,
      site('web', '/srv/web', 'api', '3000', '0.0.0.0/0 ::/0'),
      site('admin-web', '/srv/admin', 'admin-api', '3002', preserve()),
    ],
  });
});
