import { randomUUID } from 'node:crypto';
import { Module } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { FastifyAdapter, type NestFastifyApplication } from '@nestjs/platform-fastify';
import type { FastifyInstance, FastifyRequest } from 'fastify';
import type { Pool } from 'pg';
import { runAction, type Context, type Registry } from './actions.js';
import { Problem } from './errors.js';
import { openApi, type PlainRoute } from './openapi.js';

/** Turns a request into a context, or throws. Phase 01 replaces this with sessions. */
export type Authenticate = (
  request: FastifyRequest,
) => Omit<Context, 'requestId'> | Promise<Omit<Context, 'requestId'>>;

export function routes(
  server: FastifyInstance,
  pool: Pool,
  registry: Registry,
  authenticate: Authenticate,
  plain: PlainRoute[] = [],
): void {
  server.setErrorHandler((error: Error & { statusCode?: number }, request, reply) => {
    const known =
      error instanceof Problem
        ? error
        : new Problem(
            error.statusCode ?? 500,
            'server/error',
            error.statusCode ? error.message : 'Something went wrong',
          );
    if (known.status >= 500) request.log.error(error);
    void reply.status(known.status).type('application/problem+json').send({
      type: known.type,
      title: known.title,
      status: known.status,
      detail: known.detail,
      fields: known.fields,
      requestId: request.id,
    });
  });

  const spec = openApi(registry.all(), plain);
  server.get('/api/v1/openapi.json', async (request) => {
    await authenticate(request);
    return spec;
  });

  const catalogue = [...new Set(registry.all().map((a) => a.permission))];
  for (const action of registry.all()) {
    server.route({
      method: action.http.method,
      url: action.http.path.replace(/\{(\w+)\}/g, ':$1'),
      handler: async (request) => {
        const context: Context = { ...(await authenticate(request)), requestId: request.id, catalogue };
        const input =
          action.http.method === 'GET'
            ? request.query
            : { ...(request.body as object), ...(request.params as object) };
        const key = request.headers['idempotency-key'];
        const output = await runAction(
          pool,
          action,
          input,
          context,
          typeof key === 'string' ? key : undefined,
        );
        // fresh results and idempotent replays alike pass through field policies
        return context.redact ? context.redact(action.name.split('.')[1]!, output) : output;
      },
    });
  }
}

/** Links in sign-in emails carry one-time secrets in the query or path; neither belongs in a log. */
export const loggedUrl = (url: string) =>
  url.replace(/\?.*$/, '').replace(/(\/reset-password\/)[^/]+/, '$1[redacted]');

export async function serve(options: {
  port: number;
  ready: () => Promise<unknown>;
  setup?: (server: FastifyInstance) => void;
}): Promise<NestFastifyApplication> {
  class AppModule {}
  Module({})(AppModule);
  const adapter = new FastifyAdapter({
    logger: {
      serializers: {
        req: (r: { method: string; url: string }) => ({ method: r.method, url: loggedUrl(r.url) }),
      },
    },
    genReqId: () => randomUUID(),
  });
  const app = await NestFactory.create<NestFastifyApplication>(AppModule, adapter, {
    logger: ['error', 'warn'],
  });
  // init first: Nest installs its own error handler there and would replace ours
  await app.init();
  const server = adapter.getInstance() as unknown as FastifyInstance;
  server.get('/health/live', async () => ({ ok: true }));
  server.get('/health/ready', async () => {
    await options.ready();
    return { ok: true };
  });
  options.setup?.(server);
  app.enableShutdownHooks();
  // '::' takes IPv4 and IPv6: Railway's private network may use either
  await app.listen(options.port, '::');
  return app;
}
