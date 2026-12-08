import { z } from 'zod';

const Id = z.uuid();
export const Nothing = z.object({});
export const Ok = z.object({ ok: z.literal(true) });
export const ById = z.object({ id: Id });

export const MemberList = z.object({
  items: z.array(
    z.object({
      id: Id,
      name: z.string(),
      email: z.string(),
      status: z.string(),
      roles: z.array(z.object({ id: Id, name: z.string() })),
    }),
  ),
  invitations: z.array(z.object({ id: Id, email: z.string(), role: z.string(), expiresAt: z.string() })),
});
export const InviteInput = z.object({ email: z.email().max(200), roleId: Id });
export const SetRolesInput = z.object({ id: Id, roleIds: z.array(Id).min(1).max(20) });

export const RoleList = z.object({
  items: z.array(
    z.object({ id: Id, name: z.string(), isSystem: z.boolean(), permissions: z.array(z.string()) }),
  ),
  catalogue: z.array(z.string()),
});
export const SaveRoleInput = z.object({
  id: Id.optional(),
  name: z.string().trim().min(1).max(60),
  permissions: z.array(z.string()).max(500),
});
export type Members = z.infer<typeof MemberList>;
export type Roles = z.infer<typeof RoleList>;

/** The permission catalogue in plain words. `ai` says whether the assistant may ever use it. */
export const PERMISSIONS: Record<string, { label: string; ai: boolean }> = {
  'identity.member.read': { label: 'See people', ai: true },
  'identity.member.manage': { label: 'Invite people, change their roles, remove access', ai: true },
  'identity.role.read': { label: 'See roles', ai: true },
  'identity.role.manage': { label: 'Create and change roles', ai: false },
  'ai.settings.manage': { label: 'Turn the assistant and outside AI apps on or off', ai: false },
  'org.company.read': { label: 'See companies and payment terms', ai: true },
  'org.company.manage': { label: 'Change companies and payment terms', ai: false },
  'party.record.read': { label: 'See customers and suppliers', ai: true },
  'party.record.manage': { label: 'Add and change customers and suppliers', ai: true },
  'item.record.read': { label: 'See items', ai: true },
  'item.record.manage': { label: 'Add and change items', ai: true },
  'pricing.price.read': { label: 'See prices and offers', ai: true },
  'pricing.price.manage': { label: 'Change prices and offers', ai: false },
  'tax.template.read': { label: 'See tax settings', ai: true },
  'tax.template.manage': { label: 'Change tax settings', ai: false },
  'platform.activity.read': { label: 'See the activity log', ai: true },
};

export interface Me {
  user: { name: string; email: string; twoFactor: boolean };
  businesses: { id: string; name: string }[];
  business: { id: string; name: string } | null;
  permissions: string[];
  mfaRequired: boolean;
}
