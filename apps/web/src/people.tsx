import type { Members, Roles } from '@erp/contracts';
import { api, Button, ErrorText, Field, Form, Loaded, post, text } from '@erp/ui';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';

type Member = Members['items'][number];

function Row({ member, roles, canManage }: { member: Member; roles: Roles['items']; canManage: boolean }) {
  const client = useQueryClient();
  const [editing, setEditing] = useState(false);
  const refresh = () => client.invalidateQueries();
  const disable = useMutation({
    mutationFn: () => post(`/identity/members/${member.id}/disable`),
    onSuccess: refresh,
  });
  return (
    <li className="space-y-2 rounded border border-line bg-surface p-3">
      <p>
        <strong>{member.name}</strong> <span className="text-muted">{member.email}</span>
        {member.status !== 'active' && <span className="text-danger"> (no access)</span>}
      </p>
      <p className="text-sm">{member.roles.map((r) => r.name).join(', ') || 'No role'}</p>
      {canManage && member.status === 'active' && (
        <p className="flex gap-2">
          <Button onClick={() => setEditing(!editing)} aria-expanded={editing}>
            Change roles
          </Button>
          <Button
            className="bg-danger"
            disabled={disable.isPending}
            onClick={() => confirm(`Remove access for ${member.name}?`) && disable.mutate()}
          >
            Remove access
          </Button>
        </p>
      )}
      <ErrorText error={disable.error} />
      {editing && (
        <Form
          submit="Save roles"
          action={async (data) => {
            await post(`/identity/members/${member.id}/roles`, { roleIds: data.getAll('role') });
            setEditing(false);
            await refresh();
          }}
        >
          <fieldset>
            <legend className="text-sm text-muted">Roles for {member.name}</legend>
            {roles.map((role) => (
              <label key={role.id} className="mr-4 inline-flex gap-1">
                <input
                  type="checkbox"
                  name="role"
                  value={role.id}
                  defaultChecked={member.roles.some((r) => r.id === role.id)}
                />
                {role.name}
              </label>
            ))}
          </fieldset>
        </Form>
      )}
    </li>
  );
}

export function PeoplePage({ permissions }: { permissions: string[] }) {
  const client = useQueryClient();
  const members = useQuery({
    queryKey: ['identity.member.list'],
    queryFn: () => api<Members>('/identity/members'),
  });
  const canSeeRoles = permissions.includes('identity.role.read');
  const roles = useQuery({
    queryKey: ['identity.role.list'],
    queryFn: () => api<Roles>('/identity/roles'),
    enabled: canSeeRoles,
  });
  // choosing a role needs the role list
  const canManage = permissions.includes('identity.member.manage') && canSeeRoles;
  return (
    <section className="space-y-4">
      <h1 className="text-xl font-semibold">People</h1>
      <Loaded query={members}>
        {({ items, invitations }) => (
          <>
            <ul className="space-y-2">
              {items.map((m) => (
                <Row key={m.id} member={m} roles={roles.data?.items ?? []} canManage={canManage} />
              ))}
            </ul>
            {invitations.length > 0 && (
              <>
                <h2 className="font-semibold">Waiting to join</h2>
                <ul>
                  {invitations.map((i) => (
                    <li key={i.id}>
                      {i.email} as {i.role}
                    </li>
                  ))}
                </ul>
              </>
            )}
          </>
        )}
      </Loaded>
      {canManage && (
        <>
          <h2 className="font-semibold">Invite a person</h2>
          <Form
            submit="Send invitation"
            done="Invitation sent."
            action={async (data) => {
              await post('/identity/invitations', {
                email: text(data, 'email'),
                roleId: text(data, 'roleId'),
              });
              await client.invalidateQueries();
            }}
          >
            <Field label="Email" name="email" type="email" />
            <label className="flex flex-col gap-1 text-sm text-muted">
              Role
              <select
                name="roleId"
                required
                className="rounded border border-line bg-surface px-3 py-2 text-ink"
              >
                {roles.data?.items.map((r) => (
                  <option key={r.id} value={r.id}>
                    {r.name}
                  </option>
                ))}
              </select>
            </label>
          </Form>
        </>
      )}
    </section>
  );
}
