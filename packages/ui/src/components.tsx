import { useMutation, type UseQueryResult } from '@tanstack/react-query';
import type { ButtonHTMLAttributes, FormEvent, InputHTMLAttributes, ReactNode } from 'react';
import { ApiError } from './api.js';

export const Button = ({ className = '', ...props }: ButtonHTMLAttributes<HTMLButtonElement>) => (
  <button
    type="button"
    className={`rounded bg-accent px-4 py-2 text-white disabled:opacity-50 ${className}`}
    {...props}
  />
);

export const Field = ({ label, ...props }: InputHTMLAttributes<HTMLInputElement> & { label: string }) => (
  <label className="flex flex-col gap-1 text-sm text-muted">
    {label}
    <input className="rounded border border-line bg-surface px-3 py-2 text-ink" required {...props} />
  </label>
);

export const ErrorText = ({ error }: { error: Error | null }) =>
  error && (
    <p role="alert" className="text-danger">
      {error.message}
    </p>
  );

/** A form that disables itself while saving and shows why saving failed. */
export function Form({
  submit,
  action,
  done,
  children,
}: {
  submit: string;
  action: (data: FormData) => Promise<unknown>;
  done?: string;
  children: ReactNode;
}) {
  const save = useMutation({ mutationFn: action });
  const onSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const form = event.currentTarget;
    save.mutate(new FormData(form), { onSuccess: () => form.reset() });
  };
  return (
    <form onSubmit={onSubmit} className="flex flex-col items-start gap-3">
      {children}
      <Button type="submit" disabled={save.isPending}>
        {submit}
      </Button>
      <ErrorText error={save.error} />
      {done && save.isSuccess && <p role="status">{done}</p>}
    </form>
  );
}

export const text = (data: FormData, name: string) => String(data.get(name) ?? '');

/** Loading, no-permission and error states for any query. */
export function Loaded<T>({
  query,
  children,
}: {
  query: UseQueryResult<T>;
  children: (data: T) => ReactNode;
}) {
  if (query.isPending) return <p role="status">Loading…</p>;
  if (query.error) {
    const status = query.error instanceof ApiError ? query.error.status : 0;
    if (status === 401 || status === 403) return <p role="alert">You do not have permission to see this.</p>;
    return (
      <p role="alert">
        {query.error.message}{' '}
        <button type="button" className="underline" onClick={() => void query.refetch()}>
          Try again
        </button>
      </p>
    );
  }
  return <>{children(query.data)}</>;
}
