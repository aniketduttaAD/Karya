import { Readable } from 'node:stream';
import { ChatInput, Decision } from '@erp/contracts';
import type { LanguageModel } from 'ai';
import type { FastifyInstance, FastifyRequest } from 'fastify';
import { z } from 'zod';
import { Problem } from '../kernel/errors.js';
import { routes } from '../kernel/http.js';
import { Registry, type Context } from '../kernel/actions.js';
import { chat, decide, pendingApprovals } from '../modules/ai/public.js';
import { registry } from './registry.js';
import { appRoutes, mcpRoutes } from './mcp.js';
import { resolveContext, type Deps } from './session.js';

function parse<T extends z.ZodType>(schema: T, value: unknown): z.output<T> {
  const parsed = schema.safeParse(value);
  if (!parsed.success) throw new Problem(422, 'input/invalid', 'Some details are not right');
  return parsed.data;
}

/** Chat and approvals. `model` is missing when no provider key is set; the rest still works. */
export function aiRoutes(server: FastifyInstance, deps: Deps, model: LanguageModel | undefined): void {
  const actions = registry(deps.redis).all();
  const catalogue = [...new Set(actions.map((a) => a.permission))];
  const person = async (request: FastifyRequest) => {
    const resolved = await resolveContext(deps, request, catalogue);
    const context: Context = { ...resolved.context, requestId: request.id, catalogue };
    return { ...resolved, context };
  };
  // installs the shared problem-details error handler
  routes(server, deps.appPool, new Registry(), async (r) => (await person(r)).context);

  mcpRoutes(server, deps, actions, catalogue);
  appRoutes(server, deps, person);

  server.post('/api/chat', async (request, reply) => {
    const me = await person(request);
    const input = parse(ChatInput, request.body);
    if (!model) throw new Problem(503, 'ai/not-configured', 'The assistant is not set up on this server');
    const abort = new AbortController();
    reply.raw.on('close', () => abort.abort());
    const events = await chat({
      pool: deps.appPool,
      actions,
      model,
      ctx: { ...me.context, actorType: 'ai_chat' },
      ...input,
      who: { name: me.session.user.name, business: me.tenant.name },
      signal: abort.signal,
    });
    return reply.type('application/x-ndjson').send(
      Readable.from(
        (async function* () {
          for await (const event of events) yield `${JSON.stringify(event)}\n`;
        })(),
      ),
    );
  });

  server.get('/api/chat/approvals', async (request) => ({
    items: await pendingApprovals(deps.appPool, (await person(request)).context),
  }));
  server.post<{ Params: { id: string } }>('/api/chat/approvals/:id', async (request) => {
    const { context } = await person(request);
    const id = parse(z.uuid(), request.params.id);
    const { approve } = parse(Decision, request.body);
    return decide(deps.appPool, actions, context, id, approve);
  });
}
