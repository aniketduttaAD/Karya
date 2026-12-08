import { ActivityList, ActivityListInput } from '@erp/contracts';
import { defineAction } from '../../../kernel/actions.js';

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
      `select e.id, e.at, e.actor_type, e.action, e.record_type, e.changes, u.name as actor from audit_event e
       left join app_user u on u.id = e.actor_id
       where e.tenant_id = $1 order by e.at desc, e.id desc limit $2`,
      [ctx.tenantId, limit],
    );
    return {
      items: rows.map((r) => ({
        id: r.id as string,
        at: (r.at as Date).toISOString(),
        actorType: r.actor_type as string,
        action: r.action as string,
        recordType: r.record_type as string,
        actor: r.actor as string | null,
        changes: r.changes as unknown,
      })),
    };
  },
});
