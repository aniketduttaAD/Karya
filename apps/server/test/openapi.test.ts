import { readFileSync, writeFileSync } from 'node:fs';
import Fastify from 'fastify';
import type { Pool } from 'pg';
import { describe, expect, it } from 'vitest';
import { demoAuth } from '../src/composition/auth.js';
import { registry } from '../src/composition/registry.js';
import { routes, serve } from '../src/kernel/http.js';
import { openApi } from '../src/kernel/openapi.js';

const file = new URL('../openapi.json', import.meta.url);

describe('openapi', () => {
  it('lists every registered action and HTTP route', async () => {
    const server = Fastify();
    const seen: string[] = [];
    server.addHook('onRoute', (r) => {
      for (const method of [r.method].flat())
        if (method !== 'HEAD') seen.push(`${method.toLowerCase()} ${r.url}`);
    });
    routes(server, {} as Pool, registry(), demoAuth(undefined, []));
    await server.ready();
    const spec = openApi(registry().all());
    const documented = Object.entries(spec.paths).flatMap(([path, ops]) =>
      Object.keys(ops).map((m) => `${m} ${path.replace(/\{(\w+)\}/g, ':$1')}`),
    );
    expect(seen.filter((r) => r !== 'get /api/v1/openapi.json').sort()).toEqual(documented.sort());
    expect((await server.inject('/api/v1/openapi.json')).statusCode).toBe(401);
  });

  // UPDATE_OPENAPI=1 pnpm test rewrites the committed copy.
  it('matches the committed openapi.json', () => {
    const generated = `${JSON.stringify(openApi(registry().all()), null, 2)}\n`;
    if (process.env.UPDATE_OPENAPI) writeFileSync(file, generated);
    expect(readFileSync(file, 'utf8')).toBe(generated);
  });
});

describe('server', () => {
  it('answers errors as problem details', async () => {
    const app = await serve({
      port: 0,
      ready: async () => {},
      setup: (server) => routes(server, {} as Pool, registry(), demoAuth(undefined, [])),
    });
    const response = await fetch(
      `${(await app.getUrl()).replace('[::1]', '127.0.0.1')}/api/v1/platform/activity`,
    );
    expect(await response.json()).toMatchObject({ status: 401, type: 'access/sign-in-required' });
    await app.close();
  });
});
