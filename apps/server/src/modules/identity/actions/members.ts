import { randomBytes } from 'node:crypto';
import {
  ById,
  InviteInput,
  MemberList,
  Nothing,
  Ok,
  RoleList,
  SaveRoleInput,
  SetRolesInput,
} from '@erp/contracts';
import { defineAction, type HandlerContext } from '../../../kernel/actions.js';
import { sha256 } from '../../../kernel/audit.js';
import { Problem } from '../../../kernel/errors.js';
import { missing } from '../domain/access.js';
import type { AccessCache } from '../domain/ports.js';

const ai = { expose: false, group: 'identity' };
const exposed = { expose: true, group: 'identity' };

/** Locks the Owner role first, so two requests cannot each remove "the other" owner. */
async function ownerRole(ctx: HandlerContext): Promise<string> {
  const { rows } = await ctx.tx.query<{ id: string }>(
    "select id from role where is_system and name = 'Owner' for update",
  );
  return rows[0]!.id;
}

async function requireAnOwner(ctx: HandlerContext, ownerId: string) {
  const { rowCount } = await ctx.tx.query(
    `select 1 from membership_role mr join membership m on m.tenant_id = mr.tenant_id and m.id = mr.membership_id
     where mr.role_id = $1 and m.status = 'active' and mr.expires_at is null limit 1`,
    [ownerId],
  );
  if (!rowCount) throw new Problem(409, 'identity/last-owner', 'A business must always have one Owner');
}

async function permissionsOf(ctx: HandlerContext, roleIds: string[]): Promise<string[]> {
  const found = await ctx.tx.query('select 1 from role where id = any($1)', [roleIds]);
  if (found.rowCount !== new Set(roleIds).size)
    throw new Problem(404, 'identity/role-not-found', 'Role not found');
  const { rows } = await ctx.tx.query<{ permission: string }>(
    "select permission from role_permission where role_id = any($1) and effect = 'allow'",
    [roleIds],
  );
  return rows.map((r) => r.permission);
}

function requireHeld(ctx: HandlerContext, wanted: string[]) {
  const lacking = missing(wanted, ctx.permissions);
  if (lacking.length) {
    throw new Problem(
      403,
      'access/cannot-grant',
      'You cannot give a permission you do not have',
      lacking.join(', '),
    );
  }
}

/** The activity log shows names, not ids. */
async function roleNames(ctx: HandlerContext, ids: string[]): Promise<string[]> {
  const { rows } = await ctx.tx.query<{ name: string }>(
    'select name from role where id = any($1) order by 1',
    [ids],
  );
  return rows.map((r) => r.name);
}

async function member(ctx: HandlerContext, id: string) {
  const { rows } = await ctx.tx.query<{ status: string; roles: string[] }>(
    `select m.status, array(select role_id::text from membership_role mr where mr.membership_id = m.id order by 1) as roles
     from membership m where m.id = $1 for update`,
    [id],
  );
  if (!rows[0]) throw new Problem(404, 'identity/member-not-found', 'Person not found');
  // changing someone who holds more than you do is also a way to gain power
  requireHeld(ctx, rows[0].roles.length ? await permissionsOf(ctx, rows[0].roles) : []);
  return rows[0];
}

export function identityActions(cache: AccessCache) {
  const clear = (ctx: HandlerContext) => ctx.afterCommit(() => cache.clear(ctx.tenantId));

  return [
    defineAction({
      name: 'identity.member.list',
      title: 'List people',
      description: 'People in this business, their roles, and invitations not yet accepted.',
      input: Nothing,
      output: MemberList,
      permission: 'identity.member.read',
      risk: 'read',
      idempotent: false,
      ai: exposed,
      http: { method: 'GET', path: '/api/v1/identity/members' },
      handler: async (_, ctx) => {
        const members = await ctx.tx.query(
          `select m.id, u.name, u.email, m.status,
             coalesce((select json_agg(json_build_object('id', r.id, 'name', r.name) order by r.name)
               from membership_role mr join role r on r.tenant_id = mr.tenant_id and r.id = mr.role_id
               where mr.membership_id = m.id), '[]') as roles
           from membership m join app_user u on u.id = m.user_id order by u.name`,
        );
        const invitations = await ctx.tx.query(
          `select i.id, i.email, r.name as role, i.expires_at from invitation i
           join role r on r.tenant_id = i.tenant_id and r.id = i.role_id
           where i.accepted_at is null and i.expires_at > now() order by i.email`,
        );
        return {
          items: members.rows,
          invitations: invitations.rows.map((i) => ({
            id: i.id,
            email: i.email,
            role: i.role,
            expiresAt: i.expires_at.toISOString(),
          })),
        };
      },
    }),
    defineAction({
      name: 'identity.member.invite',
      title: 'Invite a person',
      description:
        'Emails an invitation to join this business with one role. roleId comes from the role list; use only an email the user typed.',
      input: InviteInput,
      output: Ok,
      permission: 'identity.member.manage',
      risk: 'commit',
      idempotent: true,
      ai: exposed,
      http: { method: 'POST', path: '/api/v1/identity/invitations' },
      preview: async ({ email, roleId }, tx) => ({
        email,
        role: (await tx.query('select name from role where id = $1', [roleId])).rows[0]?.name ?? null,
      }),
      handler: async ({ email, roleId }, ctx) => {
        requireHeld(ctx, await permissionsOf(ctx, [roleId]));
        const token = randomBytes(32).toString('base64url');
        const { rows } = await ctx.tx.query<{ id: string }>(
          `insert into invitation (tenant_id, email, role_id, token_hash, expires_at)
           values ($1, lower($2), $3, $4, now() + interval '7 days') returning id`,
          [ctx.tenantId, email, roleId, sha256(token)],
        );
        ctx.record('invitation', rows[0]!.id, {
          email: { old: null, new: email },
          role: { old: null, new: (await roleNames(ctx, [roleId]))[0] },
        });
        ctx.emit('identity.member.invited', { email, token });
        return { ok: true as const };
      },
    }),
    defineAction({
      name: 'identity.member.set-roles',
      title: 'Change roles',
      description: 'Replaces the roles of one person.',
      input: SetRolesInput,
      output: Ok,
      permission: 'identity.member.manage',
      risk: 'restricted',
      idempotent: false,
      ai,
      http: { method: 'POST', path: '/api/v1/identity/members/{id}/roles' },
      handler: async ({ id, roleIds }, ctx) => {
        const owner = await ownerRole(ctx);
        const before = await member(ctx, id);
        requireHeld(ctx, await permissionsOf(ctx, roleIds));
        await ctx.tx.query('delete from membership_role where membership_id = $1', [id]);
        await ctx.tx.query(
          'insert into membership_role (tenant_id, membership_id, role_id) select $1, $2, unnest($3::uuid[])',
          [ctx.tenantId, id, [...new Set(roleIds)]],
        );
        await requireAnOwner(ctx, owner);
        ctx.record('membership', id, {
          roles: { old: await roleNames(ctx, before.roles), new: await roleNames(ctx, roleIds) },
        });
        clear(ctx);
        return { ok: true as const };
      },
    }),
    defineAction({
      name: 'identity.member.disable',
      title: 'Remove access',
      description: 'Stops one person from using this business.',
      input: ById,
      output: Ok,
      permission: 'identity.member.manage',
      risk: 'restricted',
      idempotent: false,
      ai,
      http: { method: 'POST', path: '/api/v1/identity/members/{id}/disable' },
      handler: async ({ id }, ctx) => {
        const owner = await ownerRole(ctx);
        const before = await member(ctx, id);
        await ctx.tx.query("update membership set status = 'disabled' where id = $1", [id]);
        await requireAnOwner(ctx, owner);
        ctx.record('membership', id, { status: { old: before.status, new: 'disabled' } });
        clear(ctx);
        return { ok: true as const };
      },
    }),
    defineAction({
      name: 'identity.role.list',
      title: 'List roles',
      description: 'Roles in this business with their ids, and every permission that exists.',
      input: Nothing,
      output: RoleList,
      permission: 'identity.role.read',
      risk: 'read',
      idempotent: false,
      ai: exposed,
      http: { method: 'GET', path: '/api/v1/identity/roles' },
      handler: async (_, ctx) => {
        const { rows } = await ctx.tx.query(
          `select r.id, r.name, r.is_system as "isSystem",
             array(select permission from role_permission p where p.role_id = r.id and p.effect = 'allow' order by 1) as permissions
           from role r order by r.name`,
        );
        return { items: rows, catalogue: [...ctx.catalogue].sort() };
      },
    }),
    defineAction({
      name: 'identity.role.save',
      title: 'Save a role',
      description: 'Creates a role or replaces its permissions.',
      input: SaveRoleInput,
      output: ById,
      permission: 'identity.role.manage',
      risk: 'restricted',
      idempotent: false,
      ai,
      http: { method: 'POST', path: '/api/v1/identity/roles' },
      handler: async ({ id, name, permissions }, ctx) => {
        const unknown = permissions.filter((p) => !ctx.catalogue.includes(p));
        if (unknown.length)
          throw new Problem(422, 'identity/unknown-permission', 'Unknown permission', unknown.join(', '));
        requireHeld(ctx, permissions);
        let before: { name: string; permissions: string[] } | null = null;
        let roleId = id;
        if (roleId) {
          const found = await ctx.tx.query<{ name: string; is_system: boolean }>(
            'select name, is_system from role where id = $1 for update',
            [roleId],
          );
          if (!found.rows[0]) throw new Problem(404, 'identity/role-not-found', 'Role not found');
          if (found.rows[0].is_system)
            throw new Problem(409, 'identity/system-role', 'The Owner role cannot be changed');
          const held = await permissionsOf(ctx, [roleId]);
          requireHeld(ctx, held);
          before = { name: found.rows[0].name, permissions: held.sort() };
          await ctx.tx.query('update role set name = $2 where id = $1', [roleId, name]);
          await ctx.tx.query('delete from role_permission where role_id = $1', [roleId]);
        } else {
          const taken = await ctx.tx.query('select 1 from role where name = $1', [name]);
          if (taken.rowCount)
            throw new Problem(409, 'identity/role-exists', 'A role with this name already exists');
          roleId = (
            await ctx.tx.query<{ id: string }>(
              'insert into role (tenant_id, name) values ($1, $2) returning id',
              [ctx.tenantId, name],
            )
          ).rows[0]!.id;
        }
        await ctx.tx.query(
          'insert into role_permission (tenant_id, role_id, permission) select $1, $2, unnest($3::text[])',
          [ctx.tenantId, roleId, [...new Set(permissions)]],
        );
        ctx.record('role', roleId, {
          name: { old: before?.name ?? null, new: name },
          permissions: { old: before?.permissions ?? [], new: [...permissions].sort() },
        });
        clear(ctx);
        return { id: roleId };
      },
    }),
  ];
}
