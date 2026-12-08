import { randomUUID } from 'node:crypto';
import { ActivityList, ActivityListInput, PingCreateInput, PingView } from '@erp/contracts';
import { defineAction } from '../../kernel/actions.js';

export const createPing = defineAction({
  name: 'platform.ping.create',
  title: 'Send a test message',
  description: 'Demo change that proves audit and outbox work. Stores nothing else.',
  input: PingCreateInput,
  output: PingView,
  permission: 'platform.ping.create',
  risk: 'draft',
  idempotent: true,
  ai: { expose: false, group: 'platform' },
  http: { method: 'POST', path: '/api/v1/platform/pings' },
  handler: async (input, ctx) => {
    const ping = { id: randomUUID(), message: input.message };
    ctx.record('ping', ping.id, { message: ping.message });
    ctx.emit('platform.ping.created', ping);
    return ping;
  },
});

export const listActivity = defineAction({
  name: 'platform.activity.list',
  title: 'List recent activity',
  description: 'Newest changes recorded in this business.',
  input: ActivityListInput,
  output: ActivityList,
  permission: 'platform.activity.read',
  risk: 'read',
  idempotent: false,
  ai: { expose: true, group: 'platform' },
  http: { method: 'GET', path: '/api/v1/platform/activity' },
  handler: async ({ limit }, ctx) => {
    const { rows } = await ctx.tx.query(
      `select id, at, actor_type, action, record_type from audit_event
       where tenant_id = $1 order by at desc, id desc limit $2`,
      [ctx.tenantId, limit],
    );
    return {
      items: rows.map((r) => ({
        id: r.id as string,
        at: (r.at as Date).toISOString(),
        actorType: r.actor_type as string,
        action: r.action as string,
        recordType: r.record_type as string,
      })),
    };
  },
});
