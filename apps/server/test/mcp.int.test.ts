import { randomBytes, randomUUID } from 'node:crypto';
import { getMigrations } from 'better-auth/db/migration';
import Fastify, { type FastifyInstance } from 'fastify';
import { Redis } from 'ioredis';
import { Client, Pool } from 'pg';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { aiRoutes } from '../src/composition/ai.js';
import { apiRoutes } from '../src/composition/api.js';
import { createAuth, type Auth } from '../src/composition/auth.js';
import { sha256 } from '../src/kernel/audit.js';
import { migrate } from '../src/kernel/migrate.js';
import { permissionCache } from '../src/modules/identity/public.js';

const env = process.env;
const base = {
  host: 'localhost',
  port: Number(env.TEST_DB_PORT),
  database: 'erp',
  password: env.TEST_DB_PASSWORD,
};
const url = 'https://app.test';
const clientId = 'https://client.example.test/oauth/metadata.json';
const redirectUri = 'https://client.example.test/callback';

describe.skipIf(!env.TEST_DB_PORT)('an outside AI app over MCP', () => {
  let owner: Client;
  let appPool: Pool;
  let authPool: Pool;
  let redis: Redis;
  let auth: Auth;
  let api: FastifyInstance;
  let ai: FastifyInstance;
  let verifyLink = '';
  let cookie = '';

  beforeAll(async () => {
    owner = new Client({ ...base, user: 'erp_owner' });
    await owner.connect();
    await migrate(owner, new URL('../../../packages/db/migrations/', import.meta.url));
    appPool = new Pool({ ...base, user: 'erp_app' });
    authPool = new Pool({ ...base, user: 'erp_auth' });
    redis = new Redis({ port: Number(env.TEST_VALKEY_PORT), password: env.TEST_DB_PASSWORD! });
    auth = createAuth({
      pool: authPool,
      redis,
      url,
      secret: 'only-for-tests-0123456789abcdefghij',
      send: async (mail) => void (verifyLink = /https:\S+/.exec(mail.text)![0]),
      breachCheck: false,
      rateLimit: false,
      oauth: true,
      fetchClientMetadata: async () =>
        Response.json({
          client_id: clientId,
          client_name: 'Test assistant',
          redirect_uris: [redirectUri],
          grant_types: ['authorization_code', 'refresh_token'],
          response_types: ['code'],
          token_endpoint_auth_method: 'none',
        }),
    });
    const deps = {
      auth,
      authPool,
      appPool,
      redis,
      url,
      cache: permissionCache(redis),
      requireMfa: false,
    };
    api = Fastify({ genReqId: () => randomUUID() });
    ai = Fastify({ genReqId: () => randomUUID() });
    apiRoutes(api, deps);
    aiRoutes(ai, deps, undefined);
    await Promise.all([api.ready(), ai.ready()]);
  });
  afterAll(async () => {
    await Promise.all([api?.close(), ai?.close()]);
    redis?.disconnect();
    await Promise.all([appPool?.end(), authPool?.end(), owner?.end()]);
  });

  const call = async (server: FastifyInstance, method: 'GET' | 'POST', path: string, body?: object) => {
    const response = await server.inject({
      method,
      url: path,
      headers: { origin: url, cookie, ...(method === 'POST' ? { 'idempotency-key': randomUUID() } : {}) },
      ...(body ? { payload: body } : {}),
    });
    const set = response.cookies.map((c) => `${c.name}=${c.value}`);
    if (set.length) cookie = set.join('; ');
    return response;
  };

  const rpc = (token: string, method: string, params: object = {}) =>
    ai.inject({
      method: 'POST',
      url: '/mcp',
      headers: {
        authorization: `Bearer ${token}`,
        accept: 'application/json, text/event-stream',
        'content-type': 'application/json',
      },
      payload: { jsonrpc: '2.0', id: 1, method, params },
    });

  it('has exactly the sign-in tables the library expects', async () => {
    const plan = await getMigrations({ ...auth.options, database: authPool });
    expect(plan.toBeCreated.map((t) => t.table)).toEqual([]);
    expect(plan.toBeAdded.map((t) => [t.table, Object.keys(t.fields)])).toEqual([]);
  });

  it('connects to one business, reads, asks approval to change, and stops when told', async () => {
    const email = `${randomUUID()}@example.test`;
    const password = randomBytes(18).toString('base64url');
    await call(api, 'POST', '/api/auth/sign-up/email', { name: 'Test Person', email, password });
    await call(api, 'GET', verifyLink.slice(url.length));
    await call(api, 'POST', '/api/auth/sign-in/email', { email, password });
    const mine = (await call(api, 'POST', '/api/v1/tenants', { name: 'Mine' })).json().id as string;
    const other = (await call(api, 'POST', '/api/v1/tenants', { name: 'Other' })).json().id as string;
    await call(api, 'POST', '/api/v1/me/tenant', { tenantId: mine });
    await call(api, 'POST', '/api/v1/ai/settings', { chat: false, mcp: true, maxRisk: 'commit' });

    // discovery
    const resource = await call(api, 'GET', '/.well-known/oauth-protected-resource/mcp');
    expect(resource.json()).toMatchObject({ resource: `${url}/mcp` });
    const refused = await ai.inject({ method: 'POST', url: '/mcp', payload: {} });
    expect(refused.statusCode).toBe(401);
    expect(refused.headers['www-authenticate']).toContain('resource_metadata');

    // sign-in with PKCE
    const verifier = randomBytes(32).toString('base64url');
    const query = new URLSearchParams({
      response_type: 'code',
      client_id: clientId,
      redirect_uri: redirectUri,
      scope: 'erp:read erp:write offline_access',
      state: 's1',
      code_challenge: sha256(verifier).toString('base64url'),
      code_challenge_method: 'S256',
      resource: `${url}/mcp`,
    });
    const authorize = async (search: string) => {
      const response = await call(api, 'GET', `/api/auth/oauth2/authorize?${search}`);
      return new URL(response.headers.location ?? response.json().url, url);
    };
    // signed out: sent to sign in, and the same request is handed back afterwards
    cookie = '';
    const signIn = await authorize(query.toString());
    expect(signIn.pathname).toBe('/connect');
    await call(api, 'POST', '/api/auth/sign-in/email', { email, password });
    // two businesses and none chosen on a fresh session: pick one first
    const choose = await authorize(signIn.search.slice(1));
    expect(choose.pathname).toBe('/connect');
    await call(api, 'POST', '/api/v1/me/tenant', { tenantId: mine });
    const consentAt = await authorize(choose.search.slice(1));
    expect(consentAt.pathname).toBe('/consent');
    const approved = await call(api, 'POST', '/api/auth/oauth2/consent', {
      accept: true,
      oauth_query: consentAt.search.slice(1),
    });
    const back = new URL(approved.json().url ?? approved.json().redirect_uri);
    const tokens = await api.inject({
      method: 'POST',
      url: '/api/auth/oauth2/token',
      headers: { 'content-type': 'application/x-www-form-urlencoded' },
      payload: new URLSearchParams({
        grant_type: 'authorization_code',
        code: back.searchParams.get('code')!,
        client_id: clientId,
        redirect_uri: redirectUri,
        code_verifier: verifier,
        resource: `${url}/mcp`,
      }).toString(),
    });
    expect(tokens.statusCode, tokens.body).toBe(200);
    const token = tokens.json().access_token as string;

    const listed = await rpc(token, 'tools/list');
    expect(listed.statusCode, listed.body).toBe(200);
    expect(listed.body).toContain('identity_member_invite');
    expect(listed.body).not.toContain('identity_role_save');

    const members = await rpc(token, 'tools/call', { name: 'identity_member_list', arguments: {} });
    expect(members.body).toContain(email);
    expect(members.body).not.toContain(other);

    const roles = await call(api, 'GET', '/api/v1/identity/roles');
    const roleId = roles.json().items.find((r: { name: string }) => r.name === 'Sales').id;
    const invite = await rpc(token, 'tools/call', {
      name: 'identity_member_invite',
      arguments: { email: 'new@example.test', roleId },
    });
    expect(invite.body).toContain('waiting_for_approval');
    const [waiting] = (await call(ai, 'GET', '/api/chat/approvals')).json().items;
    expect(waiting.source).toBe('mcp');
    expect((await call(ai, 'POST', `/api/chat/approvals/${waiting.id}`, { approve: true })).statusCode).toBe(
      200,
    );

    // switching business in the app does not move the token
    await call(api, 'POST', '/api/v1/me/tenant', { tenantId: other });
    expect((await rpc(token, 'tools/call', { name: 'identity_member_list', arguments: {} })).body).toContain(
      'new@example.test',
    );
    await call(api, 'POST', '/api/v1/me/tenant', { tenantId: mine });

    await call(api, 'POST', '/api/v1/ai/settings', { chat: false, mcp: false, maxRisk: 'commit' });
    expect((await rpc(token, 'tools/list')).statusCode).toBe(403);
    await call(api, 'POST', '/api/v1/ai/settings', { chat: false, mcp: true, maxRisk: 'read' });
    expect((await rpc(token, 'tools/list')).body).not.toContain('identity_member_invite');

    const apps = (await call(ai, 'GET', '/api/chat/apps')).json().items;
    expect(apps).toMatchObject([{ name: 'Test assistant' }]);
    await call(ai, 'POST', '/api/chat/apps/revoke', { id: apps[0].id });
    expect((await rpc(token, 'tools/list')).statusCode).toBe(401);
    const log = (await call(api, 'GET', '/api/v1/platform/activity')).body;
    expect(log).toContain('ai.app.revoke');
  });
});
