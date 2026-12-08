import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { createRootRoute, createRoute, createRouter, Outlet, RouterProvider } from '@tanstack/react-router';
import { createRoot } from 'react-dom/client';
import { ActivityPage } from './activity.js';
import './styles.css';

const root = createRootRoute({
  component: () => (
    <div className="min-h-screen bg-canvas text-ink">
      <header className="flex items-center gap-6 border-b border-line bg-surface px-6 py-3">
        <strong>ERP</strong>
        <a href="/docs/" className="text-sm text-accent underline">
          API reference
        </a>
      </header>
      <main className="mx-auto max-w-4xl p-6">
        <Outlet />
      </main>
    </div>
  ),
});
const router = createRouter({
  routeTree: root.addChildren([
    createRoute({ getParentRoute: () => root, path: '/', component: ActivityPage }),
  ]),
});

createRoot(document.getElementById('root')!).render(
  <QueryClientProvider client={new QueryClient()}>
    <RouterProvider router={router} />
  </QueryClientProvider>,
);
