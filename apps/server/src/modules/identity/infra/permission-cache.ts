import type { Redis } from 'ioredis';
import type { PoolClient } from 'pg';
import type { FieldMode, Grant } from '../domain/access.js';

export interface MemberAccess {
  grants: Grant[];
  roles: string[];
  fields: [string, FieldMode][];
  active: boolean;
}

export async function loadAccess(tx: PoolClient, membershipId: string): Promise<MemberAccess> {
  const member = await tx.query(
    `select 1 from membership m join tenant t on t.id = m.tenant_id
     where m.id = $1 and m.status = 'active' and t.status = 'active'`,
    [membershipId],
  );
  const rows = await tx.query<{ name: string; permission: string | null; effect: 'allow' | 'deny' | null }>(
    `select r.name, p.permission, p.effect from membership_role mr
     join role r on r.tenant_id = mr.tenant_id and r.id = mr.role_id
     left join role_permission p on p.tenant_id = r.tenant_id and p.role_id = r.id
     where mr.membership_id = $1 and (mr.expires_at is null or mr.expires_at > now())`,
    [membershipId],
  );
  const fields = await tx.query<{ field: string; mode: FieldMode }>(
    `select f.field, f.mode from field_policy f join membership_role mr on mr.tenant_id = f.tenant_id and mr.role_id = f.role_id
     where mr.membership_id = $1`,
    [membershipId],
  );
  return {
    active: member.rowCount === 1,
    roles: [...new Set(rows.rows.map((r) => r.name))],
    grants: rows.rows.flatMap((r) =>
      r.permission ? [{ permission: r.permission, effect: r.effect ?? 'allow' }] : [],
    ),
    fields: fields.rows.map((f) => [f.field, f.mode]),
  };
}

// One version number per tenant: bumping it forgets every member's cached permissions at once.
export const permissionCache = (redis: Redis) => ({
  async get(
    tenantId: string,
    membershipId: string,
    load: () => Promise<MemberAccess>,
  ): Promise<MemberAccess> {
    const version = (await redis.get(`${tenantId}:perm-version`)) ?? '0';
    const key = `${tenantId}:perm:${version}:${membershipId}`;
    const cached = await redis.get(key);
    if (cached) return JSON.parse(cached) as MemberAccess;
    const fresh = await load();
    await redis.set(key, JSON.stringify(fresh), 'EX', 300);
    return fresh;
  },
  clear: (tenantId: string) => redis.incr(`${tenantId}:perm-version`),
});

export type PermissionCache = ReturnType<typeof permissionCache>;
