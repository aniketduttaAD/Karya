import type { ActivityItem } from '@erp/contracts';
import { api, Loaded } from '@erp/ui';
import { useQuery } from '@tanstack/react-query';
import { createColumnHelper } from '@tanstack/react-table';
import { DataTable } from './data-table.js';

const show = (value: unknown): string =>
  value === null || value === undefined || (Array.isArray(value) && !value.length)
    ? 'nothing'
    : Array.isArray(value)
      ? value.join(', ')
      : String(value);

const describe = (changes: unknown): string =>
  Object.entries((changes ?? {}) as Record<string, { old: unknown; new: unknown }>)
    .map(([field, c]) => `${field}: ${show(c.old)} → ${show(c.new)}`)
    .join('; ');

const column = createColumnHelper<ActivityItem>();
const columns = [
  column.accessor('at', { header: 'When', cell: (c) => new Date(c.getValue()).toLocaleString() }),
  column.accessor((e) => e.actor ?? e.actorType, { id: 'by', header: 'By' }),
  column.accessor('action', { header: 'Action' }),
  column.accessor((e) => describe(e.changes), { id: 'changes', header: 'Old → new' }),
];

export function ActivityPage() {
  const activity = useQuery({
    queryKey: ['platform.activity.list'],
    queryFn: () => api<{ items: ActivityItem[] }>('/platform/activity'),
  });
  return (
    <section className="space-y-4">
      <h1 className="text-xl font-semibold">Activity</h1>
      <Loaded query={activity}>
        {({ items }) =>
          items.length ? (
            <DataTable caption="Recent activity" columns={columns} rows={items} />
          ) : (
            <p className="text-muted">Nothing has changed yet.</p>
          )
        }
      </Loaded>
    </section>
  );
}
