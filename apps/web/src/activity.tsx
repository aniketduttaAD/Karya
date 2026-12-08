import type { ActivityItem } from '@erp/contracts';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { createColumnHelper } from '@tanstack/react-table';
import { useState, type FormEvent } from 'react';
import { api, ApiError } from './api.js';
import { DataTable } from './data-table.js';

const column = createColumnHelper<ActivityItem>();
const columns = [
  column.accessor('at', { header: 'When', cell: (c) => new Date(c.getValue()).toLocaleString() }),
  column.accessor('action', { header: 'Action' }),
  column.accessor('recordType', { header: 'Record' }),
  column.accessor('actorType', { header: 'By' }),
];

export function ActivityPage() {
  const client = useQueryClient();
  const [message, setMessage] = useState('');
  const activity = useQuery({
    queryKey: ['platform.activity.list'],
    queryFn: () => api<{ items: ActivityItem[] }>('/platform/activity'),
  });
  const ping = useMutation({
    mutationFn: (text: string) =>
      api('/platform/pings', {
        method: 'POST',
        headers: { 'content-type': 'application/json', 'idempotency-key': crypto.randomUUID() },
        body: JSON.stringify({ message: text }),
      }),
    onSuccess: () => {
      setMessage('');
      return client.invalidateQueries({ queryKey: ['platform.activity.list'] });
    },
  });
  const submit = (event: FormEvent) => {
    event.preventDefault();
    ping.mutate(message);
  };

  if (activity.isPending) return <p role="status">Loading activity…</p>;
  if (activity.error) {
    const status = activity.error instanceof ApiError ? activity.error.status : 0;
    if (status === 401 || status === 403) return <p role="alert">You do not have permission to see this.</p>;
    return (
      <p role="alert">
        {activity.error.message}{' '}
        <button className="underline" onClick={() => void activity.refetch()}>
          Try again
        </button>
      </p>
    );
  }
  return (
    <section className="space-y-4">
      <h1 className="text-xl font-semibold">Activity</h1>
      <form onSubmit={submit} className="flex items-end gap-2">
        <label className="flex flex-col text-sm text-muted">
          Test message
          <input
            className="rounded border border-line bg-surface px-3 py-2 text-ink"
            value={message}
            onChange={(e) => setMessage(e.target.value)}
            required
            maxLength={200}
          />
        </label>
        <button
          className="rounded bg-accent px-4 py-2 text-white disabled:opacity-50"
          disabled={ping.isPending}
        >
          Send
        </button>
      </form>
      {ping.error && (
        <p role="alert" className="text-danger">
          {ping.error.message}
        </p>
      )}
      {activity.data.items.length ? (
        <DataTable caption="Recent activity" columns={columns} rows={activity.data.items} />
      ) : (
        <p className="text-muted">Nothing yet. Send a test message to create the first entry.</p>
      )}
    </section>
  );
}
