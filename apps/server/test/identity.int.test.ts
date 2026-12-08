import { randomUUID } from 'node:crypto';
import Fastify, { type FastifyInstance } from 'fastify';
import { Redis } from 'ioredis';
import { Client, Pool } from 'pg';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { apiRoutes } from '../src/composition/api.js';
import { createAuth } from '../src/composition/auth.js';
import { handleJob } from '../src/composition/jobs.js';
import { registry } from '../src/composition/registry.js';
import { verifyAudit } from '../src/kernel/audit.js';
import { dispatchDue } from '../src/kernel/dispatch.js';
import type { Mail } from '../src/kernel/mail.js';
import { migrate } from '../src/kernel/migrate.js';
import { relayOutbox } from '../src/kernel/outbox.js';
import { unitOfWork } from '../src/kernel/uow.js';
import { permissionCache } from '../src/modules/identity/public.js';

const env = process.env;
const base = {
  host: 'localhost',
  port: Number(env.TEST_DB_PORT),
  database: 'erp',
  password: env.TEST_DB_PASSWORD,
};
const url = 'https://app.test';

describe.skipIf(!env.TEST_DB_PORT)('sign-up, tenants and roles', () => {
  let owner: Client;
  let appPool: Pool;
  let authPool: Pool;
  let redis: Redis;
  let server: FastifyInstance;
  const mails: Mail[] = [];
  const send = async (mail: Mail) => void mails.push(mail);

  beforeAll(async () => {
    owner = new Client({ ...base, user: 'erp_owner' });
    await owner.connect();
    await migrate(owner, new URL('../../../packages/db/migrations/', import.meta.url));
    appPool = new Pool({ ...base, user: 'erp_app' });
    authPool = new Pool({ ...base, user: 'erp_auth' });
    redis = new Redis({ port: Number(env.TEST_VALKEY_PORT), password: env.TEST_DB_PASSWORD! });
    const auth = createAuth({
      pool: authPool,
      redis,
      url,
      secret: 'only-for-tests-0123456789abcdefghij',
      send,
      breachCheck: false,
      rateLimit: false,
      oauth: true,
    });
    server = Fastify({ genReqId: () => randomUUID() });
    apiRoutes(server, {
      auth,
      authPool,
      appPool,
      redis,
      url,
      cache: permissionCache(redis),
      requireMfa: false,
    });
    await server.ready();
  });
  afterAll(async () => {
    await server?.close();
    redis?.disconnect();
    await Promise.all([appPool?.end(), authPool?.end(), owner?.end()]);
  });

  const person = () => {
    const jar = new Map<string, string>();
    const email = `${randomUUID()}@example.test`;
    const call = async (
      method: 'GET' | 'POST',
      path: string,
      body?: object,
      headers: Record<string, string> = {},
    ) => {
      const response = await server.inject({
        method,
        url: path,
        headers: {
          origin: url,
          cookie: [...jar].map(([k, v]) => `${k}=${v}`).join('; '),
          'idempotency-key': randomUUID(),
          ...headers,
        },
        ...(body ? { payload: body } : {}),
      });
      for (const c of response.cookies) jar.set(c.name, c.value);
      const json = String(response.headers['content-type']).includes('json');
      return { status: response.statusCode, body: json ? JSON.parse(response.body) : null };
    };
    const signUp = async () => {
      await call('POST', '/api/auth/sign-up/email', {
        email,
        password: 'a-long-password-1',
        name: 'Test Person',
      });
      const link = mails.findLast((m) => m.to === email)!.text.match(/http\S+/)![0];
      await call('GET', link.slice(url.length));
    };
    return { email, call, signUp };
  };
  type Business = Awaited<ReturnType<typeof business>>;
  const business = async () => {
    const p = person();
    await p.signUp();
    const created = await p.call('POST', '/api/v1/tenants', { name: 'Asha Traders' });
    expect(created.status).toBe(200);
    return { ...p, tenantId: created.body.id as string };
  };
  const roleId = async (p: Business, name: string) =>
    (await p.call('GET', '/api/v1/identity/roles')).body.items.find((r: { name: string }) => r.name === name)
      .id as string;
  const memberId = async (p: Business, email: string) =>
    (await p.call('GET', '/api/v1/identity/members')).body.items.find(
      (m: { email: string }) => m.email === email,
    ).id as string;

  const drain = async () => {
    const queued: { id: string; tenantId: string; topic: string; payload: unknown }[] = [];
    while (await relayOutbox(appPool, async (m) => queued.push(m)));
    for (const m of queued) await handleJob(appPool, send, 'default', { id: m.id, name: m.topic, data: m });
  };

  const join = async (host: Business, role: string) => {
    const guest = person();
    await host.call('POST', '/api/v1/identity/invitations', {
      email: guest.email,
      roleId: await roleId(host, role),
    });
    await drain();
    const token = mails.findLast((m) => m.to === guest.email)!.text.match(/invite#(\S+)/)![1]!;
    await guest.signUp();
    expect((await guest.call('POST', '/api/v1/invitations/accept', { token })).status).toBe(200);
    return guest;
  };

  it('signs up, creates a business once, and records it', async () => {
    const a = await business();
    const again = await a.call('POST', '/api/v1/tenants', { name: 'Asha Traders' });
    expect(again.body.id).toBe(a.tenantId);
    const me = (await a.call('GET', '/api/v1/me')).body;
    expect(me.businesses).toHaveLength(1);
    expect(me.permissions).toContain('identity.role.manage');
    const log = (await a.call('GET', '/api/v1/platform/activity')).body.items;
    expect(log.map((e: { action: string }) => e.action)).toEqual(['identity.tenant.create']);
  });

  it('refuses a write from another site, and an unsigned request', async () => {
    const a = await business();
    const forged = await a.call(
      'POST',
      '/api/v1/identity/roles',
      { name: 'X', permissions: [] },
      { origin: 'http://evil.test' },
    );
    expect(forged.status).toBe(403);
    expect((await person().call('GET', '/api/v1/identity/roles')).status).toBe(401);
  });

  it('limits an invited colleague to their role, and applies role changes at once', async () => {
    const a = await business();
    const guest = await join(a, 'Auditor');
    expect((await guest.call('GET', '/api/v1/identity/members')).status).toBe(200);
    expect(
      (await guest.call('POST', '/api/v1/identity/roles', { name: 'Mine', permissions: [] })).status,
    ).toBe(403);
    const id = await memberId(a, guest.email);
    await a.call('POST', `/api/v1/identity/members/${id}/roles`, { roleIds: [await roleId(a, 'Admin')] });
    expect(
      (await guest.call('POST', '/api/v1/identity/roles', { name: 'Mine', permissions: [] })).status,
    ).toBe(200);
  });

  it('keeps one owner and never lets anyone grant what they lack', async () => {
    const a = await business();
    const ownerMember = await memberId(a, a.email);
    const demote = await a.call('POST', `/api/v1/identity/members/${ownerMember}/roles`, {
      roleIds: [await roleId(a, 'Sales')],
    });
    expect(demote.body.type).toBe('identity/last-owner');
    const disable = await a.call('POST', `/api/v1/identity/members/${ownerMember}/disable`, {});
    expect(disable.body.type).toBe('identity/last-owner');

    // a clerk who may manage people, and nothing else
    await a.call('POST', '/api/v1/identity/roles', {
      name: 'People clerk',
      permissions: ['identity.member.manage', 'identity.member.read', 'identity.role.read'],
    });
    const clerk = await join(a, 'People clerk');
    const self = await memberId(a, clerk.email);
    const grab = await clerk.call('POST', `/api/v1/identity/members/${self}/roles`, {
      roleIds: [await roleId(a, 'Admin')],
    });
    expect(grab.body.type).toBe('access/cannot-grant');
    const touchOwner = await clerk.call('POST', `/api/v1/identity/members/${ownerMember}/disable`, {});
    expect(touchOwner.body.type).toBe('access/cannot-grant');
  });

  it('shows old and new values in an unbroken activity log', async () => {
    const a = await business();
    const saved = await a.call('POST', '/api/v1/identity/roles', { name: 'Clerk', permissions: [] });
    await a.call('POST', '/api/v1/identity/roles', {
      id: saved.body.id,
      name: 'Senior clerk',
      permissions: ['identity.role.read'],
    });
    const [latest] = (await a.call('GET', '/api/v1/platform/activity')).body.items;
    expect(latest.changes.name).toEqual({ old: 'Clerk', new: 'Senior clerk' });
    expect(latest.actor).toBe('Test Person');
    expect(
      await unitOfWork(appPool, { tenantId: a.tenantId }, (tx) => verifyAudit(tx, a.tenantId)),
    ).toBeNull();
  });

  // Contract test: every registered action, called by business B with business A's ids.
  it('gives business B nothing of business A through any action', async () => {
    const a = await business();
    const aRole = await roleId(a, 'Sales');
    await a.call('POST', '/api/v1/identity/invitations', { email: 'hidden@example.test', roleId: aRole });
    const aMember = await memberId(a, a.email);
    const made = async (path: string, body: object) => (await a.call('POST', path, body)).body.id as string;
    const aCompany = await made('/api/v1/org/companies', {
      name: 'Secret Co',
      country: 'IN',
      currency: 'INR',
    });
    const aParty = await made('/api/v1/party/records', { name: 'Secret Customer' });
    const aItem = await made('/api/v1/item/records', { code: 'S-1', name: 'Secret Item' });
    const aList = await made('/api/v1/pricing/lists', { name: 'Secret list', currency: 'INR' });
    const own = (body: object) => ({ body, ownOnly: true });
    const row = [{ code: 'B-1', name: 'Mine' }];
    const b = await business();
    const attacks: Record<string, { path?: string; body?: object; ownOnly?: boolean }> = {
      'ai.settings.get': {},
      // names no record, so it can only ever change the caller's own business
      'ai.settings.save': { body: { chat: true, mcp: true, maxRisk: 'read' }, ownOnly: true },
      'platform.activity.list': {},
      'identity.member.list': {},
      'identity.role.list': {},
      'identity.member.invite': { body: { email: 'y@example.test', roleId: aRole } },
      'identity.member.set-roles': {
        path: `/api/v1/identity/members/${aMember}/roles`,
        body: { roleIds: [aRole] },
      },
      'identity.member.disable': { path: `/api/v1/identity/members/${aMember}/disable`, body: {} },
      'identity.role.save': { body: { id: aRole, name: 'Taken', permissions: [] } },
      'org.company.list': {},
      'org.company.save': { body: { id: aCompany, name: 'Taken', country: 'IN', currency: 'INR' } },
      'org.term.list': {},
      'org.term.save': own({ name: 'Net 30', dueDays: 30 }),
      'party.group.list': {},
      'party.group.save': own({ kind: 'customer', name: 'Retail' }),
      'party.record.list': {},
      'party.record.save': { body: { id: aParty, name: 'Taken' } },
      'party.record.import': own({ rows: row, dryRun: false }),
      'item.record.list': {},
      'item.record.save': { body: { id: aItem, code: 'T-1', name: 'Taken' } },
      'item.record.import': own({ rows: row, dryRun: false }),
      'pricing.list.list': {},
      'pricing.list.save': own({ name: 'Retail', currency: 'INR' }),
      'pricing.price.set': { body: { priceListId: aList, itemId: aItem, rate: '1' } },
      'pricing.offer.list': {},
      'pricing.offer.save': {
        body: { name: 'X', itemIds: [aItem], benefit: 'percent_off', value: '5', startsOn: '2026-01-01' },
      },
      'pricing.quote.get': { body: { lines: [{ itemId: aItem, qty: '1' }] } },
      'tax.template.list': {},
      'tax.template.save': own({ name: 'GST18', rows: [{ component: 'GST', rate: '18' }] }),
    };
    const all = registry(redis).all();
    // a new action fails this test until someone writes its attack
    expect(Object.keys(attacks).sort()).toEqual(all.map((x) => x.name).sort());
    for (const action of all) {
      const attack = attacks[action.name]!;
      const response = await b.call(
        action.http.method as 'GET' | 'POST',
        attack.path ?? action.http.path,
        attack.body,
      );
      if (action.risk === 'read') {
        for (const s of [
          aMember,
          aRole,
          a.email,
          a.tenantId,
          'hidden@example.test',
          aCompany,
          aParty,
          aItem,
          'Secret',
        ]) {
          expect(JSON.stringify(response.body)).not.toContain(s);
        }
      } else expect([action.name, response.status]).toEqual([action.name, attack.ownOnly ? 200 : 404]);
    }
    expect((await a.call('GET', '/api/v1/ai/settings')).body.chat).toBe(false);
  });

  it('prices with offers and tax, imports 10,000 items, and finds a misspelled customer', async () => {
    const a = await business();
    const post = async (path: string, body: object) => {
      const response = await a.call('POST', path, body);
      expect([path, response.status, response.body?.detail]).toEqual([path, 200, undefined]);
      return response.body;
    };
    await post('/api/v1/org/companies', { name: 'Asha', country: 'IN', currency: 'INR' });
    const list = await post('/api/v1/pricing/lists', { name: 'Retail', currency: 'INR' });
    await post('/api/v1/tax/templates', { name: 'GST18', rows: [{ component: 'GST', rate: '18' }] });
    const item = await post('/api/v1/item/records', {
      code: 'TEA',
      name: 'Tea 1kg',
      taxCode: 'GST18',
      barcodes: ['890001'],
    });
    const price = { priceListId: list.id, itemId: item.id };
    await post('/api/v1/pricing/prices', { ...price, rate: '90' });
    await post('/api/v1/pricing/prices', { ...price, rate: '100' });
    await post('/api/v1/pricing/offers', {
      name: 'Bulk',
      minQty: '5',
      benefit: 'percent_off',
      value: '10',
      startsOn: '2026-01-01',
    });
    const quote = await post('/api/v1/pricing/quote', { lines: [{ itemId: item.id, qty: '10' }] });
    expect([quote.netTotal, quote.grandTotal]).toEqual(['900.00', '1062.00']);
    expect(quote.lines[0].trace.join(' ')).toContain('Bulk');

    for (let from = 0; from < 10_000; from += 2000) {
      const rows = Array.from({ length: 2000 }, (_, i) => ({
        code: `I-${from + i}`,
        name: `Item ${from + i}`,
      }));
      const result = await post('/api/v1/item/import', { rows, dryRun: false });
      expect([result.created, result.errors]).toEqual([2000, []]);
    }
    // a later file without a tax column keeps the tax; bad rows are named and the rest still go in
    const again = await post('/api/v1/item/import', {
      dryRun: false,
      rows: [
        { code: 'TEA', name: 'Tea 1 kg' },
        { code: 'NEW', name: '' },
      ],
    });
    expect([again.updated, again.errors.map((e: { row: number }) => e.row)]).toEqual([1, [3]]);
    const [tea] = (await a.call('GET', '/api/v1/item/records?search=890001')).body.items;
    expect([tea.name, tea.taxCode]).toEqual(['Tea 1 kg', 'GST18']);

    for (const name of ['Sharma Traders', 'Sharma Trading Co', 'Verma Stores'])
      await post('/api/v1/party/records', { name });
    const found = (await a.call('GET', '/api/v1/party/records?search=Sharma%20Tradrs')).body.items;
    expect(found[0].name).toBe('Sharma Traders');
    expect(found.map((p: { name: string }) => p.name)).not.toContain('Verma Stores');
  });

  it('dispatches a due task exactly once and verifies the chain', async () => {
    const a = await business();
    await owner.query(
      "update scheduled_task set next_run_at = now() - interval '3 days' where tenant_id = $1",
      [a.tenantId],
    );
    await dispatchDue(appPool, 1000);
    await dispatchDue(appPool, 1000);
    await drain();
    const runs = await unitOfWork(appPool, { tenantId: a.tenantId }, (tx) =>
      tx.query("select status from job_run where job_type = 'job:platform.audit-verify'"),
    );
    expect(runs.rows).toEqual([{ status: 'done' }]);
  });
});
