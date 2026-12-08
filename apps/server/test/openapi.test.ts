import { readFileSync, writeFileSync } from 'node:fs';
import Fastify from 'fastify';
import type { Redis } from 'ioredis';
import type { Pool } from 'pg';
import { describe, expect, it } from 'vitest';
import { adminRoutes, adminSpecRoutes, type AdminDeps } from '../src/composition/admin.js';
import { accountRoutes } from '../src/composition/account.js';
import { apiRoutes } from '../src/composition/api.js';
import { registry } from '../src/composition/registry.js';
import type { Deps } from '../src/composition/session.js';
import { Problem } from '../src/kernel/errors.js';
import { routes, serve } from '../src/kernel/http.js';
import { openApi } from '../src/kernel/openapi.js';

const file = new URL('../openapi.json', import.meta.url);
const spec = () => openApi(registry({} as Redis).all(), accountRoutes);

describe('openapi', () => {
  it('lists every registered action and hand-written route', async () => {
    const server = Fastify();
    const seen: string[] = [];
    server.addHook('onRoute', (r) => {
      for (const method of [r.method].flat())
        if (method !== 'HEAD') seen.push(`${method.toLowerCase()} ${r.url}`);
    });
    apiRoutes(server, { auth: {}, redis: {}, url: 'http://x' } as Deps);
    await server.ready();
    const documented = Object.entries(spec().paths).flatMap(([path, ops]) =>
      Object.keys(ops).map((m) => `${m} ${path.replace(/\{(\w+)\}/g, ':$1')}`),
    );
    // sign-in routes belong to the auth library, and the spec does not describe itself
    const ours = seen.filter(
      (r) => !r.includes('/api/auth/') && !r.includes('/.well-known/') && r !== 'get /api/v1/openapi.json',
    );
    expect(ours.sort()).toEqual(documented.sort());
  });

  // UPDATE_OPENAPI=1 pnpm test rewrites the committed copy.
  it('matches the committed openapi.json', () => {
    const generated = `${JSON.stringify(spec(), null, 2)}\n`;
    if (process.env.UPDATE_OPENAPI) writeFileSync(file, generated);
    expect(readFileSync(file, 'utf8')).toBe(generated);
  });
});

describe('admin openapi', () => {
  it('lists every admin route', async () => {
    const server = Fastify();
    const seen: string[] = [];
    server.addHook('onRoute', (r) => {
      for (const method of [r.method].flat())
        if (method !== 'HEAD') seen.push(`${method.toLowerCase()} ${r.url}`);
    });
    adminRoutes(server, { url: 'http://x' } as AdminDeps);
    await server.ready();
    const ours = seen.filter(
      (r) => !r.includes('/api/auth/') && !r.includes('/.well-known/') && r !== 'get /api/v1/openapi.json',
    );
    const documented = adminSpecRoutes.map(
      (r) => `${r.method.toLowerCase()} ${r.path.replace(/\{(\w+)\}/g, ':$1')}`,
    );
    expect(ours.sort()).toEqual(documented.sort());
  });
});

describe('server', () => {
  it('answers errors as problem details', async () => {
    const refuse = () => {
      throw new Problem(401, 'access/sign-in-required', 'Please sign in');
    };
    const app = await serve({
      port: 0,
      ready: async () => {},
      setup: (server) => routes(server, {} as Pool, registry({} as Redis), refuse),
    });
    const response = await fetch(
      `${(await app.getUrl()).replace('[::1]', '127.0.0.1')}/api/v1/identity/roles`,
    );
    expect(await response.json()).toMatchObject({ status: 401, type: 'access/sign-in-required' });
    await app.close();
  });
});
