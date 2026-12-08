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

interface Said {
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
