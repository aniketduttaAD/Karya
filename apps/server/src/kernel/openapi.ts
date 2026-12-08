import { z } from 'zod';
import type { Action } from './actions.js';

const schema = (s: z.ZodType, io: 'input' | 'output') => {
  const rest = z.toJSONSchema(s, { io }) as Record<string, unknown>;
  delete rest.$schema;
  return rest as { properties?: Record<string, unknown>; required?: string[] };
};

/** A hand-written route, listed in the spec beside the actions. */
export interface PlainRoute {
  method: 'GET' | 'POST';
  path: string;
  title: string;
  input?: z.ZodType;
}

export function openApi(actions: Action[], plain: PlainRoute[] = []) {
  const paths: Record<string, Record<string, unknown>> = {};
  for (const a of actions) {
    const input = schema(a.input, 'input');
    const isGet = a.http.method === 'GET';
    const parameters: unknown[] = isGet
      ? Object.entries(input.properties ?? {}).map(([name, s]) => ({
          name,
          in: 'query',
          required: input.required?.includes(name) ?? false,
          schema: s,
        }))
      : [];
    if (a.idempotent)
      parameters.push({ name: 'Idempotency-Key', in: 'header', required: true, schema: { type: 'string' } });
    (paths[a.http.path] ??= {})[a.http.method.toLowerCase()] = {
      operationId: a.name,
      summary: a.title,
      description: a.description,
      tags: [a.ai.group],
      parameters,
      ...(isGet
        ? {}
        : { requestBody: { required: true, content: { 'application/json': { schema: input } } } }),
      responses: {
        '200': { description: 'OK', content: { 'application/json': { schema: schema(a.output, 'output') } } },
        default: { description: 'Problem details', content: { 'application/problem+json': {} } },
      },
    };
  }
  for (const r of plain) {
    (paths[r.path] ??= {})[r.method.toLowerCase()] = {
      summary: r.title,
      tags: ['account'],
      ...(r.input
        ? {
            requestBody: {
              required: true,
              content: { 'application/json': { schema: schema(r.input, 'input') } },
            },
          }
        : {}),
      responses: { '200': { description: 'OK' }, default: { description: 'Problem details' } },
    };
  }
  return { openapi: '3.1.0', info: { title: 'ERP API', version: '1' }, paths };
}
