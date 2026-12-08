import {
  api,
  ApiError,
  authClient,
  Button,
  Field,
  Form,
  Loaded,
  post,
  SignIn,
  text,
  TwoStepSetup,
} from '@erp/ui';
import { QueryClient, QueryClientProvider, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { createRoot } from 'react-dom/client';
import './styles.css';

interface Business {
  id: string;
  name: string;
  slug: string;
  status: 'active' | 'suspended';
  modules: string[];
  members: number;
  ai: { chat: boolean; mcp: boolean; maxRisk: string; dailyTokens: number; killed: boolean } | null;
  created_at: string;
}

function BusinessPage({
  business,
  canChange,
  back,
}: {
  business: Business;
  canChange: boolean;
  back: () => void;
}) {
  const client = useQueryClient();
  const next = business.status === 'active' ? 'suspended' : 'active';
  const save = async (change: object) => {
    await post(`/tenants/${business.id}`, change);
    await client.invalidateQueries();
  };
  return (
    <section className="space-y-4">
      <Button onClick={back}>All businesses</Button>
      <h1 className="text-xl font-semibold">{business.name}</h1>
      <p>
        {business.status}, {business.members} people, created{' '}
        {new Date(business.created_at).toLocaleDateString()}
      </p>
      {canChange && (
        <>
          <h2 className="font-semibold">AI policy</h2>
          <Form
            key={JSON.stringify(business.ai)}
            submit="Save AI policy"
            done="Saved."
            action={async (data) => {
              await post(`/tenants/${business.id}/ai`, {
                chat: data.has('chat'),
                mcp: data.has('mcp'),
                killed: data.has('killed'),
                maxRisk: text(data, 'maxRisk'),
                dailyTokens: Number(text(data, 'dailyTokens')),
                reason: text(data, 'reason'),
              });
              await client.invalidateQueries();
            }}
          >
            {(
              [
                ['chat', 'Assistant allowed', business.ai?.chat ?? true],
                ['mcp', 'Outside AI apps allowed', business.ai?.mcp ?? true],
                ['killed', 'Stop all AI now', business.ai?.killed ?? false],
              ] as const
            ).map(([name, label, on]) => (
              <label key={name} className="flex gap-2">
                <input type="checkbox" name={name} defaultChecked={on} />
                {label}
              </label>
            ))}
            <label className="flex flex-col text-sm text-muted">
              Highest level
              <select name="maxRisk" defaultValue={business.ai?.maxRisk ?? 'commit'}>
                <option value="read">read</option>
                <option value="draft">draft</option>
                <option value="commit">commit</option>
              </select>
            </label>
            <Field
              label="Tokens per day"
              name="dailyTokens"
              type="number"
              min={0}
              defaultValue={business.ai?.dailyTokens ?? 200000}
            />
            <Field label="Reason for the AI change" name="reason" minLength={5} maxLength={300} />
          </Form>
          <h2 className="font-semibold">Modules</h2>
          <Form
            key={business.modules.join()}
            submit="Save modules"
            action={(data) =>
              save({
                modules: text(data, 'modules')
                  .split(',')
                  .map((m) => m.trim())
                  .filter(Boolean),
                reason: text(data, 'reason'),
              })
            }
          >
            <Field
              label="Modules, separated by commas"
              name="modules"
              defaultValue={business.modules.join(', ')}
              required={false}
            />
            <Field
              label="Reason (recorded in their activity log)"
              name="reason"
              minLength={5}
              maxLength={300}
            />
          </Form>
          <h2 className="font-semibold">{next === 'suspended' ? 'Suspend' : 'Reactivate'}</h2>
          <Form
            key={next}
            submit={next === 'suspended' ? 'Suspend business' : 'Reactivate business'}
            action={(data) => save({ status: next, reason: text(data, 'reason') })}
          >
            <Field label="Reason" name="reason" minLength={5} maxLength={300} />
          </Form>
        </>
      )}
    </section>
  );
}

function Businesses({ canChange }: { canChange: boolean }) {
  const list = useQuery({ queryKey: ['tenants'], queryFn: () => api<{ items: Business[] }>('/tenants') });
  const [open, setOpen] = useState<string>();
  return (
    <Loaded query={list}>
      {({ items }) => {
        const chosen = items.find((b) => b.id === open);
        if (chosen)
          return <BusinessPage business={chosen} canChange={canChange} back={() => setOpen(undefined)} />;
        if (!items.length) return <p className="text-muted">No businesses yet.</p>;
        return (
          <section className="space-y-2">
            <h1 className="text-xl font-semibold">Businesses</h1>
            <ul>
              {items.map((b) => (
                <li key={b.id}>
                  <button type="button" className="text-accent underline" onClick={() => setOpen(b.id)}>
                    {b.name}
                  </button>{' '}
                  <span className="text-muted">
                    {b.status}, {b.members} people
                  </span>
                </li>
              ))}
            </ul>
          </section>
        );
      }}
    </Loaded>
  );
}

function Admin() {
  const client = useQueryClient();
  const refresh = () => client.invalidateQueries();
  const staff = useQuery({
    queryKey: ['staff'],
    queryFn: () => api<{ role: string }>('/staff/me'),
    retry: false,
  });
  const error = staff.error instanceof ApiError ? staff.error : null;
  if (error?.status === 401) return <SignIn onDone={refresh} />;
  const signOut = async () => {
    await authClient.signOut();
    location.reload();
  };
  return (
    <>
      <header className="flex justify-between border-b border-line bg-surface px-6 py-3">
        <strong>ERP admin</strong>
        <button type="button" className="text-sm underline" onClick={() => void signOut()}>
          Sign out
        </button>
      </header>
      <main className="mx-auto max-w-4xl p-6">
        {error?.type === 'access/mfa-required' ? (
          <TwoStepSetup onDone={refresh} />
        ) : error?.status === 403 ? (
          <p role="alert">This account is not staff.</p>
        ) : (
          <Loaded query={staff}>{({ role }) => <Businesses canChange={role === 'super_admin'} />}</Loaded>
        )}
      </main>
    </>
  );
}

createRoot(document.getElementById('root')!).render(
  <QueryClientProvider client={new QueryClient()}>
    <div className="min-h-screen bg-canvas text-ink">
      <Admin />
    </div>
  </QueryClientProvider>,
);
