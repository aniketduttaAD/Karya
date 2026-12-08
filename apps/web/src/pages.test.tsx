// @vitest-environment jsdom
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { cleanup, render, screen } from '@testing-library/react';
import axe from 'axe-core';
import type { ReactNode } from 'react';
import { afterEach, expect, it, vi } from 'vitest';
import { CompanyPage, ItemsPage, PartiesPage, PricesPage, TaxPage } from './catalogue.js';
import { parseCsv, toCsv, toRows } from './spreadsheet.js';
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

const empty = { items: [] };
for (const path of [
  'party/records?search=',
  'item/records?search=',
  'party/groups',
  'org/terms',
  'org/companies',
])
  bodies[`/api/v1/${path}`] = empty;
for (const path of ['pricing/lists', 'pricing/offers', 'tax/templates']) bodies[`/api/v1/${path}`] = empty;

it.each([
  ['parties', <PartiesPage permissions={[]} />, 'No customers or suppliers yet.'],
  ['items', <ItemsPage permissions={[]} />, 'No items yet.'],
  ['tax', <TaxPage permissions={[]} />, 'No tax settings yet.'],
  ['company', <CompanyPage permissions={[]} />, 'No payment terms yet.'],
])('shows an empty %s page without buttons or accessibility faults', async (_, page, text) => {
  const { container } = draw(page);
  await screen.findByText(text);
  expect(screen.queryAllByRole('button')).toEqual([]);
  expect(await violations(container)).toEqual([]);
});

it.each([
  ['parties', <PartiesPage permissions={['party.record.manage']} />, 'No customers or suppliers yet.'],
  ['items', <ItemsPage permissions={['item.record.manage']} />, 'No items yet.'],
  ['prices', <PricesPage permissions={['pricing.price.manage']} />, 'No offers yet.'],
  ['tax', <TaxPage permissions={['tax.template.manage']} />, 'No tax settings yet.'],
])('has no accessibility faults in the %s forms', async (_, page, text) => {
  const { container } = draw(page);
  await screen.findByText(text);
  expect(await violations(container)).toEqual([]);
});

it('reads quoted CSV cells and never writes a formula', () => {
  expect(toRows(parseCsv('code,name\r\nA1,"Tea, ""green""\nloose"\n,\n'))).toEqual([
    { code: 'A1', name: 'Tea, "green"\nloose' },
  ]);
  expect(toCsv([['=1+1']])).toBe('"\'=1+1"');
});
