// @vitest-environment jsdom
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen } from '@testing-library/react';
import axe from 'axe-core';
import { expect, it, vi } from 'vitest';
import { ActivityPage } from './activity.js';

it('shows activity with no accessibility violations', async () => {
  const items = [
    {
      id: '1',
      at: '2026-12-08T00:00:00Z',
      actorType: 'system',
      action: 'platform.ping.create',
      recordType: 'ping',
    },
  ];
  vi.stubGlobal('fetch', async () => new Response(JSON.stringify({ items })));
  const { container } = render(
    <QueryClientProvider client={new QueryClient()}>
      <ActivityPage />
    </QueryClientProvider>,
  );
  await screen.findByText('platform.ping.create');
  // colour contrast needs real layout, which jsdom lacks
  const result = await axe.run(container, { rules: { 'color-contrast': { enabled: false } } });
  expect(result.violations).toEqual([]);
});
