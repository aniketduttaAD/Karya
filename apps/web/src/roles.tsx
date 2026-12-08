import { PERMISSIONS, type Roles } from '@erp/contracts';
import { api, Button, Field, Form, Loaded, post, text } from '@erp/ui';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';

type Role = Roles['items'][number];
const label = (permission: string) => PERMISSIONS[permission]?.label ?? permission;

function Editor({
  role,
  catalogue,
  onDone,
}: {
  role: Role | undefined;
  catalogue: string[];
  onDone: () => void;
}) {
  const client = useQueryClient();
  return (
    <Form
      submit="Save role"
      action={async (data) => {
        await post('/identity/roles', {
          id: role?.id,
          name: text(data, 'name'),
          permissions: data.getAll('permission'),
        });
        await client.invalidateQueries();
        onDone();
      }}
    >
      <Field label="Role name" name="name" defaultValue={role?.name} maxLength={60} />
      <table className="w-full border border-line bg-surface text-left text-sm">
        <caption className="sr-only">Permissions</caption>
        <thead>
          <tr>
            <th scope="col" className="px-3 py-2">
              Allowed to
            </th>
            <th scope="col" className="px-3 py-2">
              Assistant may use
            </th>
          </tr>
        </thead>
        <tbody>
          {catalogue.map((p) => (
            <tr key={p} className="border-t border-line">
              <td className="px-3 py-2">
                <label className="flex gap-2">
                  <input
                    type="checkbox"
                    name="permission"
                    value={p}
                    defaultChecked={role?.permissions.includes(p)}
                  />
                  {label(p)}
                </label>
              </td>
              <td className="px-3 py-2">{PERMISSIONS[p]?.ai ? 'Yes' : 'Never'}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </Form>
  );
}

export function RolesPage({ permissions }: { permissions: string[] }) {
  const roles = useQuery({ queryKey: ['identity.role.list'], queryFn: () => api<Roles>('/identity/roles') });
  const [editing, setEditing] = useState<string>();
  const canManage = permissions.includes('identity.role.manage');
  return (
    <section className="space-y-4">
      <h1 className="text-xl font-semibold">Roles</h1>
      <Loaded query={roles}>
        {({ items, catalogue }) => (
          <>
            <ul className="space-y-2">
              {items.map((role) => (
                <li key={role.id} className="rounded border border-line bg-surface p-3">
                  <strong>{role.name}</strong>
                  <p className="text-sm text-muted">
                    {role.isSystem ? 'Everything' : role.permissions.map(label).join(', ') || 'Nothing yet'}
                  </p>
                  {canManage && !role.isSystem && (
                    <Button onClick={() => setEditing(role.id)}>Edit {role.name}</Button>
                  )}
                </li>
              ))}
            </ul>
            {canManage && !editing && <Button onClick={() => setEditing('new')}>New role</Button>}
            {editing && (
              <Editor
                key={editing}
                role={items.find((r) => r.id === editing)}
                catalogue={catalogue}
                onDone={() => setEditing(undefined)}
              />
            )}
          </>
        )}
      </Loaded>
    </section>
  );
}
