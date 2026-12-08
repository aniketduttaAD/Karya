import { api, ErrorText, post } from '@erp/ui';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useEffect, useRef, useState } from 'react';

export interface Found {
  id: string;
  code: string;
  name: string;
}

const useFound = (path: string, search: string) =>
  useQuery({
    queryKey: [path, search],
    queryFn: () => api<{ items: Found[] }>(`${path}?limit=8&search=${encodeURIComponent(search)}`),
    enabled: search.length > 0,
    retry: false,
  });

const input = 'rounded border border-line bg-surface px-3 py-2 text-ink';

/**
 * Type to find a record, or make it on the spot. The chosen id is sent with the surrounding form as `name`.
 */
export function Picker({
  label,
  name,
  kind,
  canCreate,
}: {
  label: string;
  name: string;
  kind: 'party' | 'item';
  canCreate?: boolean;
}) {
  const client = useQueryClient();
  const [search, setSearch] = useState('');
  const [chosen, setChosen] = useState<Found>();
  const found = useFound(`/${kind}/records`, chosen ? '' : search);
  const create = useMutation({
    mutationFn: async () => {
      // an item needs a code; the typed name gives a readable one that can be changed later
      const code =
        search
          .toUpperCase()
          .replace(/[^A-Z0-9]+/g, '-')
          .slice(0, 40) || 'ITEM';
      const made = await post<{ id: string }>(
        `/${kind}/records`,
        kind === 'item' ? { code, name: search } : { name: search },
      );
      return { id: made.id, code, name: search };
    },
    onSuccess: async (record) => {
      setChosen(record);
      await client.invalidateQueries();
    },
  });
  return (
    <div className="flex flex-col gap-1 text-sm text-muted">
      <label className="flex flex-col gap-1">
        {label}
        <input
          className={input}
          value={chosen ? chosen.name : search}
          autoComplete="off"
          onChange={(e) => {
            setChosen(undefined);
            setSearch(e.target.value);
          }}
        />
      </label>
      <input type="hidden" name={name} value={chosen?.id ?? ''} />
      {!chosen && search && (
        <ul aria-label={`${label} matches`} className="rounded border border-line bg-surface">
          {found.data?.items.map((r) => (
            <li key={r.id}>
              <button
                type="button"
                className="w-full px-3 py-1 text-left text-ink"
                onClick={() => setChosen(r)}
              >
                {r.name} <span className="text-muted">{r.code}</span>
              </button>
            </li>
          ))}
          {canCreate && (
            <li>
              <button
                type="button"
                className="w-full px-3 py-1 text-left text-accent underline"
                disabled={create.isPending}
                onClick={() => create.mutate()}
              >
                Create “{search}”
              </button>
            </li>
          )}
        </ul>
      )}
      <ErrorText error={create.error ?? found.error} />
    </div>
  );
}

/** Ctrl/Cmd+K from anywhere: pages, customers, suppliers and items. */
export function Search({
  pages,
  go,
}: {
  pages: [string, string][];
  go: (to: string, search?: string) => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [search, setSearch] = useState('');
  const parties = useFound('/party/records', search);
  const items = useFound('/item/records', search);
  const open = () => {
    setSearch('');
    dialog.current?.showModal();
  };
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        open();
      }
    };
    addEventListener('keydown', onKey);
    return () => removeEventListener('keydown', onKey);
  }, []);
  const row = (key: string, text: string, to: string, query?: string) => (
    <li key={key}>
      <button
        type="button"
        className="w-full px-2 py-1 text-left"
        onClick={() => {
          dialog.current?.close();
          go(to, query);
        }}
      >
        {text}
      </button>
    </li>
  );
  return (
    <>
      <button type="button" className="text-sm underline" onClick={open}>
        Search <kbd>Ctrl K</kbd>
      </button>
      <dialog
        ref={dialog}
        aria-label="Search"
        className="m-auto w-full max-w-md rounded border border-line bg-surface p-4 text-ink"
      >
        <form method="dialog" className="space-y-2">
          <label className="flex flex-col gap-1 text-sm text-muted">
            Search everything
            <input autoFocus className={input} value={search} onChange={(e) => setSearch(e.target.value)} />
          </label>
          <ul>
            {pages
              .filter(([, label]) => label.toLowerCase().includes(search.toLowerCase()))
              .map(([to, label]) => row(to, `Go to ${label}`, to))}
            {parties.data?.items.map((r) => row(r.id, `${r.name} (${r.code})`, '/parties', r.name))}
            {items.data?.items.map((r) => row(r.id, `${r.name} (${r.code})`, '/items', r.name))}
          </ul>
          <button className="text-sm underline">Close</button>
        </form>
      </dialog>
    </>
  );
}
