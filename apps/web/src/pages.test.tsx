// @vitest-environment jsdom
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { cleanup, render, screen } from '@testing-library/react';
import axe from 'axe-core';
import type { ReactNode } from 'react';
import { afterEach, expect, it, vi } from 'vitest';
import { ActivityPage } from './activity.js';
import { PeoplePage } from './people.js';
import { RolesPage } from './roles.js';

afterEach(cleanup);

const id = '00000000-0000-0000-0000-000000000001';
const bodies: Record<string, unknown> = {
  '/api/v1/platform/activity': {
    items: [
      {
        id,
        at: '2026-12-08T00:00:00Z',
        actorType: 'user',
        actor: 'Asha',
        action: 'identity.role.save',
        recordType: 'role',
        changes: { name: { old: 'Clerk', new: 'Senior clerk' } },
      },
    ],
  },
  '/api/v1/identity/members': {
    items: [
      { id, name: 'Asha', email: 'asha@example.test', status: 'active', roles: [{ id, name: 'Sales' }] },
    ],
    invitations: [],
  },
  '/api/v1/identity/roles': {
    items: [{ id, name: 'Sales', isSystem: false, permissions: [] }],
    catalogue: ['identity.role.read'],
  },
};

const draw = (page: ReactNode) => {
  vi.stubGlobal('fetch', async (url: string) => new Response(JSON.stringify(bodies[url])));
  return render(<QueryClientProvider client={new QueryClient()}>{page}</QueryClientProvider>);
};
// colour contrast needs real layout, which jsdom lacks
const violations = async (container: HTMLElement) =>
  (await axe.run(container, { rules: { 'color-contrast': { enabled: false } } })).violations;

it('shows old and new values in the activity log', async () => {
  const { container } = draw(<ActivityPage />);
  await screen.findByText('name: Clerk → Senior clerk');
  expect(await violations(container)).toEqual([]);
});

it.each([
  [
    'people',
    <PeoplePage permissions={['identity.member.read', 'identity.role.read']} />,
    'asha@example.test',
  ],
  ['roles', <RolesPage permissions={['identity.role.read']} />, 'Nothing yet'],
])('draws no buttons on the %s page without permission to change', async (_, page, text) => {
  const { container } = draw(page);
  await screen.findByText(text);
  expect(screen.queryAllByRole('button')).toEqual([]);
  expect(await violations(container)).toEqual([]);
});

it('offers the buttons to someone who may use them', async () => {
  const { container } = draw(
    <PeoplePage permissions={['identity.member.read', 'identity.member.manage', 'identity.role.read']} />,
  );
  await screen.findByRole('button', { name: 'Remove access' });
  await screen.findByRole('option', { name: 'Sales' });
  expect(await violations(container)).toEqual([]);
});
