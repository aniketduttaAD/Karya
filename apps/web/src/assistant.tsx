import type { AiSettingsView, ChatEvent, Preview } from '@erp/contracts';
import { api, ApiError, Button, Field, Form, Loaded, post } from '@erp/ui';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';

interface Waiting {
  id: string;
  preview: Preview;
}

export function ApprovalCard({ id, preview }: Waiting) {
  const client = useQueryClient();
  const [state, setState] = useState<string>();
  const decide = async (approve: boolean) => {
    setState('Working…');
    try {
      const response = await fetch(`/api/chat/approvals/${id}`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ approve }),
      });
      if (!response.ok) throw new Error((await response.json().catch(() => ({}))).title ?? 'Not saved');
      setState(approve ? 'Done.' : 'Cancelled.');
      await client.invalidateQueries();
    } catch (error) {
      setState((error as Error).message);
    }
  };
  return (
    <section aria-label={preview.title} className="space-y-2 rounded border border-line bg-surface p-3">
      <h3 className="font-semibold">{preview.title}</h3>
      <p className="text-sm text-muted">{preview.effect}</p>
      <dl className="text-sm">
        {Object.entries(preview.details).map(([key, value]) => (
          <div key={key} className="flex gap-2">
            <dt className="text-muted">{key}</dt>
            <dd>{String(value)}</dd>
          </div>
        ))}
      </dl>
      {state ? (
        <p role="status">{state}</p>
      ) : (
        <div className="flex gap-2">
          <Button onClick={() => void decide(true)}>Approve</Button>
          <button type="button" className="underline" onClick={() => void decide(false)}>
            Cancel
          </button>
        </div>
      )}
    </section>
  );
}

/** Reads the newline-delimited answer as it arrives. */
async function ask(body: object, on: (event: ChatEvent) => void) {
  const response = await fetch('/api/chat', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(body),
  });
  if (!response.ok || !response.body) {
    const problem = await response.json().catch(() => ({}));
    throw new ApiError(response.status, problem.title ?? 'The assistant is not available');
  }
  let rest = '';
  for await (const chunk of response.body.pipeThrough(new TextDecoderStream())) {
    const lines = (rest + chunk).split('\n');
    rest = lines.pop()!;
    for (const line of lines) on(JSON.parse(line) as ChatEvent);
  }
}

interface Records {
  title: string;
  rows: Record<string, unknown>[];
}

const shownAs = (value: unknown): string =>
  Array.isArray(value)
    ? value.map(shownAs).join(', ')
    : value && typeof value === 'object'
      ? String((value as { name?: unknown }).name ?? JSON.stringify(value))
      : String(value ?? '');

export function RecordCard({ title, rows }: Records) {
  const columns = Object.keys(rows[0] ?? {}).filter((k) => !/(^id|Id)$/.test(k) && k !== 'changes');
  return (
    <div className="overflow-x-auto rounded border border-line bg-surface p-3">
      <table className="text-sm">
        <caption className="text-left font-semibold">{title}</caption>
        <thead>
          <tr>
            {columns.map((c) => (
              <th key={c} scope="col" className="pr-4 text-left text-muted">
                {c}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((row, i) => (
            <tr key={i}>
              {columns.map((c) => (
                <td key={c} className="pr-4">
                  {shownAs(row[c])}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

interface Said {
  records?: Records[];
  from: 'You' | 'Assistant';
  text: string;
  cards: Waiting[];
}

export function AssistantPanel() {
  const [log, setLog] = useState<Said[]>([]);
  const [conversationId, setConversationId] = useState<string>();
  const waiting = useQuery({
    queryKey: ['approvals'],
    queryFn: async () => {
      const response = await fetch('/api/chat/approvals');
      if (!response.ok) throw new ApiError(response.status, 'Could not load approvals');
      return (await response.json()) as { items: Waiting[] };
    },
    retry: false,
  });
  const reply = (change: (said: Said) => Said) => setLog((all) => [...all.slice(0, -1), change(all.at(-1)!)]);
  const shown = new Set(log.flatMap((s) => s.cards.map((c) => c.id)));
  return (
    <aside aria-label="Assistant" className="space-y-3 rounded border border-line p-4">
      <h2 className="font-semibold">Assistant</h2>
      {waiting.data?.items
        .filter((w) => !shown.has(w.id))
        .map((w) => (
          <ApprovalCard key={w.id} {...w} />
        ))}
      {log.length === 0 && <p className="text-muted">Ask about your business, or how to do something.</p>}
      <div aria-live="polite" className="space-y-3">
        {log.map((said, i) => (
          <div key={i}>
            <strong className="text-sm">{said.from}</strong>
            <p className="whitespace-pre-wrap">{said.text || '…'}</p>
            {said.records?.map((r, n) => (
              <RecordCard key={n} {...r} />
            ))}
            {said.cards.map((card) => (
              <ApprovalCard key={card.id} {...card} />
            ))}
          </div>
        ))}
      </div>
      <Form
        submit="Send"
        action={async (data) => {
          const message = String(data.get('message'));
          setLog((all) => [
            ...all,
            { from: 'You', text: message, cards: [] },
            { from: 'Assistant', text: '', cards: [] },
          ]);
          try {
            await ask({ message, conversationId, page: location.pathname }, (event) => {
              if (event.type === 'start') setConversationId(event.conversationId);
              if (event.type === 'text') reply((s) => ({ ...s, text: s.text + event.text }));
              if (event.type === 'records') reply((s) => ({ ...s, records: [...(s.records ?? []), event] }));
              if (event.type === 'approval') reply((s) => ({ ...s, cards: [...s.cards, event] }));
              if (event.type === 'error') reply((s) => ({ ...s, text: event.message }));
            });
          } catch (error) {
            reply((s) => ({ ...s, text: (error as Error).message }));
          }
        }}
      >
        <Field label="Your question" name="message" maxLength={4000} autoComplete="off" />
      </Form>
    </aside>
  );
}

export function AiSettingsPage() {
  const client = useQueryClient();
  const settings = useQuery({ queryKey: ['ai'], queryFn: () => api<AiSettingsView>('/ai/settings') });
  const check = (name: string, label: string, on: boolean) => (
    <label className="flex gap-2">
      <input type="checkbox" name={name} defaultChecked={on} />
      {label}
    </label>
  );
  return (
    <Loaded query={settings}>
      {(s) => (
        <section className="space-y-3">
          <h1 className="text-xl font-semibold">AI</h1>
          <p>
            Turning this on sends your questions, and the records needed to answer them, to the AI provider.
          </p>
          <p className="text-muted">
            Used today: {s.usage.tokens} of {s.usage.limit} tokens.
            {!s.platform.chat && ' The assistant is currently turned off by the platform.'}
          </p>
          <Form
            submit="Save"
            done="Saved."
            action={async (data) => {
              await post('/ai/settings', {
                chat: data.has('chat'),
                mcp: data.has('mcp'),
                maxRisk: data.get('maxRisk'),
              });
              await client.invalidateQueries();
            }}
          >
            {check('chat', 'Assistant', s.chat)}
            {check('mcp', 'Outside AI apps', s.mcp)}
            <label className="flex flex-col text-sm text-muted">
              Highest thing AI may do
              <select
                name="maxRisk"
                defaultValue={s.maxRisk}
                className="rounded border border-line px-2 py-1"
              >
                <option value="read">Only look</option>
                <option value="draft">Prepare drafts</option>
                <option value="commit">Make changes that I approve</option>
              </select>
            </label>
          </Form>
        </section>
      )}
    </Loaded>
  );
}

interface Connected {
  id: string;
  name: string;
  scopes: string[];
  lastUsedAt: string | null;
}

const send = async <T,>(path: string, body?: object): Promise<T> => {
  const response = await fetch(
    path,
    body && { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) },
  );
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw new ApiError(response.status, data.title ?? data.message ?? 'Something went wrong');
  return data as T;
};

export function ConnectedApps() {
  const client = useQueryClient();
  const apps = useQuery({
    queryKey: ['apps'],
    queryFn: () => send<{ items: Connected[] }>('/api/chat/apps'),
  });
  const waiting = useQuery({
    queryKey: ['approvals'],
    queryFn: () => send<{ items: Waiting[] }>('/api/chat/approvals'),
  });
  return (
    <section className="space-y-3">
      <h2 className="font-semibold">Waiting for your approval</h2>
      <Loaded query={waiting}>
        {({ items }) =>
          items.length ? (
            items.map((w) => <ApprovalCard key={w.id} {...w} />)
          ) : (
            <p className="text-muted">Nothing is waiting.</p>
          )
        }
      </Loaded>
      <h2 className="font-semibold">Connected apps</h2>
      <p className="text-sm">
        To connect an AI app, give it this address: <code>{`${location.origin}/mcp`}</code>
      </p>
      <Loaded query={apps}>
        {({ items }) =>
          items.length ? (
            <ul className="space-y-2">
              {items.map((a) => (
                <li key={a.id} className="flex flex-wrap items-center gap-3">
                  <span>{a.name}</span>
                  <span className="text-sm text-muted">
                    {a.scopes.filter((s) => s.startsWith('erp:')).join(', ')}, last used{' '}
                    {a.lastUsedAt ? new Date(a.lastUsedAt).toLocaleString() : 'never'}
                  </span>
                  <button
                    type="button"
                    className="underline"
                    onClick={async () => {
                      await send('/api/chat/apps/revoke', { id: a.id });
                      await client.invalidateQueries();
                    }}
                  >
                    Remove
                  </button>
                </li>
              ))}
            </ul>
          ) : (
            <p className="text-muted">No apps are connected.</p>
          )
        }
      </Loaded>
    </section>
  );
}

/** The question an outside app asks before it may act for you. */
export function Consent({
  businesses,
  current,
}: {
  businesses: { id: string; name: string }[];
  current: string;
}) {
  const query = new URLSearchParams(location.search);
  const app = query.get('client_id') ?? 'An app';
  const scopes = (query.get('scope') ?? '').split(' ');
  const answer = async (accept: boolean) => {
    const result = await send<{ url?: string; redirect_uri?: string }>('/api/auth/oauth2/consent', {
      accept,
      oauth_query: location.search.slice(1),
    });
    location.assign(result.url ?? result.redirect_uri ?? '/');
  };
  return (
    <section className="mx-auto max-w-sm space-y-4 p-6">
      <h1 className="text-xl font-semibold">Connect an AI app</h1>
      <p className="break-all">
        <strong>{app}</strong> wants to work with your business.
      </p>
      <label className="flex flex-col text-sm text-muted">
        Business
        <select
          className="rounded border border-line px-2 py-1 text-ink"
          value={current}
          onChange={async (e) => {
            await post('/me/tenant', { tenantId: e.target.value });
            // asked again, so the answer is tied to the business now shown
            location.assign(`/connect${location.search}`);
          }}
        >
          {!current && <option value="">Choose…</option>}
          {businesses.map((b) => (
            <option key={b.id} value={b.id}>
              {b.name}
            </option>
          ))}
        </select>
      </label>
      <ul className="list-disc pl-5">
        <li>See what you can see</li>
        {scopes.includes('erp:write') && <li>Prepare changes that you approve here</li>}
      </ul>
      <Form submit="Allow" action={() => answer(true)}>
        <button type="button" className="underline" onClick={() => void answer(false)}>
          Refuse
        </button>
      </Form>
    </section>
  );
}
