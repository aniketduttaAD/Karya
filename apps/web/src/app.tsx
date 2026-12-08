import type { Me } from '@erp/contracts';
import { api, ApiError, authClient, Button, Field, Form, Loaded, post, SignIn, text, unwrap } from '@erp/ui';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { createRootRoute, createRoute, createRouter, Link, Outlet } from '@tanstack/react-router';
import { createContext, useContext, useEffect, useState } from 'react';
import { ActivityPage } from './activity.js';
import { AiSettingsPage, AssistantPanel, ConnectedApps, Consent } from './assistant.js';
import { CompanyPage, ItemsPage, PartiesPage, PricesPage, TaxPage } from './catalogue.js';
import { Search } from './find.js';
import { PeoplePage } from './people.js';
import { RolesPage } from './roles.js';
import { SecurityPage } from './security.js';

const MeContext = createContext<Me | null>(null);
const useMe = () => useContext(MeContext)!;
const signOut = async () => {
  await authClient.signOut();
  location.assign('/');
};

function ResetPassword() {
  const token = new URLSearchParams(location.search).get('token') ?? '';
  return (
    <section className="mx-auto max-w-sm space-y-4 p-6">
      <h1 className="text-xl font-semibold">Choose a new password</h1>
      <Form
        submit="Save password"
        action={async (data) => {
          await unwrap(authClient.resetPassword({ newPassword: text(data, 'password'), token }));
          location.assign('/');
        }}
      >
        <Field
          label="New password"
          name="password"
          type="password"
          minLength={10}
          autoComplete="new-password"
        />
      </Form>
    </section>
  );
}

function Join() {
  return (
    <section className="mx-auto max-w-sm space-y-4 p-6">
      <h1 className="text-xl font-semibold">Join a business</h1>
      <Form
        submit="Accept invitation"
        action={async () => {
          await post('/invitations/accept', { token: location.hash.slice(1) });
          location.assign('/');
        }}
      >
        <p>You were invited. Accepting adds the business to your account.</p>
      </Form>
    </section>
  );
}

/** Creating switches to the new business, so everything reloads. */
function NewBusiness() {
  return (
    <section className="mx-auto max-w-sm space-y-4 p-6">
      <h1 className="text-xl font-semibold">Set up your business</h1>
      <Form
        submit="Create business"
        action={async (data) => {
          await post('/tenants', {
            name: text(data, 'name'),
            timezone: Intl.DateTimeFormat().resolvedOptions().timeZone,
          });
          location.assign('/');
        }}
      >
        <Field label="Business name" name="name" minLength={2} maxLength={80} />
      </Form>
    </section>
  );
}

function Shell({ me }: { me: Me }) {
  const can = (p: string) => me.permissions.includes(p);
  const [assistant, setAssistant] = useState(false);
  const item = (to: string, label: string) => (
    <Link to={to} className="text-sm text-accent underline" activeProps={{ 'aria-current': 'page' }}>
      {label}
    </Link>
  );
  const pages = (
    [
      ['/parties', 'Customers', 'party.record.read'],
      ['/items', 'Items', 'item.record.read'],
      ['/prices', 'Prices', 'pricing.price.read'],
      ['/tax', 'Tax', 'tax.template.read'],
      ['/company', 'Company', 'org.company.read'],
    ] as const
  ).flatMap(([to, label, permission]): [string, string][] => (can(permission) ? [[to, label]] : []));
  return (
    <>
      <header className="flex flex-wrap items-center gap-6 border-b border-line bg-surface px-6 py-3">
        <strong>ERP</strong>
        <nav aria-label="Main" className="flex flex-wrap gap-4">
          {pages.map(([to, label]) => (
            <span key={to}>{item(to, label)}</span>
          ))}
          {can('platform.activity.read') && item('/', 'Activity')}
          {can('identity.member.read') && item('/people', 'People')}
          {can('identity.role.read') && item('/roles', 'Roles')}
          {item('/ai', 'AI')}
          {item('/security', 'Security')}
          <a href="/docs/" className="text-sm text-accent underline">
            API reference
          </a>
        </nav>
        <label className="ml-auto text-sm text-muted">
          Business{' '}
          <select
            className="rounded border border-line bg-surface px-2 py-1 text-ink"
            value={me.business?.id ?? ''}
            onChange={async (e) => {
              await post('/me/tenant', { tenantId: e.target.value });
              location.assign('/');
            }}
          >
            {!me.business && <option value="">Choose…</option>}
            {me.businesses.map((b) => (
              <option key={b.id} value={b.id}>
                {b.name}
              </option>
            ))}
          </select>
        </label>
        {/* a full load, so the page opens already filtered to what was picked */}
        <Search pages={pages} go={(to, q) => location.assign(q ? `${to}?q=${encodeURIComponent(q)}` : to)} />
        {item('/new-business', 'New business')}
        <button
          type="button"
          aria-expanded={assistant}
          className="text-sm underline"
          onClick={() => setAssistant(!assistant)}
        >
          Assistant
        </button>
        <button type="button" className="text-sm underline" onClick={() => void signOut()}>
          Sign out
        </button>
      </header>
      <main className="mx-auto max-w-4xl space-y-4 p-6">
        {me.mfaRequired && (
          <p role="status" className="rounded border border-line bg-surface p-3">
            You can look but not change anything until you turn on two-step sign-in.{' '}
            {item('/security', 'Turn it on')}
          </p>
        )}
        {assistant && <AssistantPanel />}
        <Outlet />
      </main>
    </>
  );
}

/** Signed in now, so pick a business if needed and hand the outside app's request back to the server. */
function ResumeConnect({ me }: { me: Me }) {
  const resume = () => location.replace(`/api/auth/oauth2/authorize${location.search}`);
  useEffect(() => {
    if (me.business) resume();
  }, []);
  if (me.business) return <p role="status">Connecting…</p>;
  return (
    <section className="mx-auto max-w-sm space-y-3 p-6">
      <h1 className="text-xl font-semibold">Which business should the app work with?</h1>
      {!me.businesses.length && <p>Create a business first, then connect the app again.</p>}
      {me.businesses.map((b) => (
        <Button
          key={b.id}
          onClick={async () => {
            await post('/me/tenant', { tenantId: b.id });
            resume();
          }}
        >
          {b.name}
        </Button>
      ))}
    </section>
  );
}

/** Decides what a visitor may see before any page renders. The URL stays as it was. */
function Gate() {
  const client = useQueryClient();
  const me = useQuery({
    queryKey: ['me'],
    queryFn: () => api<Me>('/me'),
    retry: false,
    enabled: location.pathname !== '/reset',
  });
  if (location.pathname === '/reset') return <ResetPassword />;
  if (me.error instanceof ApiError && me.error.status === 401) {
    return <SignIn allowSignUp onDone={() => client.invalidateQueries()} />;
  }
  return (
    <Loaded query={me}>
      {(data) =>
        location.pathname === '/connect' ? (
          <ResumeConnect me={data} />
        ) : location.pathname === '/consent' && data.businesses.length ? (
          <Consent businesses={data.businesses} current={data.business?.id ?? ''} />
        ) : location.pathname === '/invite' ? (
          <Join />
        ) : !data.businesses.length ? (
          <>
            <NewBusiness />
            <p className="text-center">
              <Button onClick={() => void signOut()}>Sign out</Button>
            </p>
          </>
        ) : (
          <MeContext.Provider value={data}>
            <Shell me={data} />
          </MeContext.Provider>
        )
      }
    </Loaded>
  );
}

const root = createRootRoute({
  component: () => (
    <div className="min-h-screen bg-canvas text-ink">
      <Gate />
    </div>
  ),
});
const page = (path: string, component: () => React.ReactNode) =>
  createRoute({ getParentRoute: () => root, path, component });

export const router = createRouter({
  routeTree: root.addChildren([
    page('/', () => <ActivityPage />),
    page('/people', () => <PeoplePage permissions={useMe().permissions} />),
    page('/roles', () => <RolesPage permissions={useMe().permissions} />),
    page('/parties', () => <PartiesPage permissions={useMe().permissions} />),
    page('/items', () => <ItemsPage permissions={useMe().permissions} />),
    page('/prices', () => <PricesPage permissions={useMe().permissions} />),
    page('/tax', () => <TaxPage permissions={useMe().permissions} />),
    page('/company', () => <CompanyPage permissions={useMe().permissions} />),
    page('/ai', () => (
      <>
        {useMe().permissions.includes('ai.settings.manage') && <AiSettingsPage />}
        <ConnectedApps />
      </>
    )),
    page('/security', () => <SecurityPage twoFactor={useMe().user.twoFactor} />),
    page('/new-business', () => <NewBusiness />),
    // these two are drawn by the gate
    page('/invite', () => null),
    page('/connect', () => null),
    page('/consent', () => null),
    page('/reset', () => null),
  ]),
});
