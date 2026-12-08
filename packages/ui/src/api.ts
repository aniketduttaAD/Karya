export class ApiError extends Error {
  constructor(
    readonly status: number,
    message: string,
    readonly type = '',
  ) {
    super(message);
  }
}

export async function api<T>(path: string, init?: RequestInit): Promise<T> {
  const response = await fetch(`/api/v1${path}`, init);
  const body = await response.json().catch(() => ({}));
  if (!response.ok) {
    const fields = (body.errors ?? []).map((e: { message: string }) => e.message).join(', ');
    throw new ApiError(
      response.status,
      [body.title ?? 'Something went wrong', fields].filter(Boolean).join(': '),
      body.type,
    );
  }
  return body as T;
}

export const post = <T = unknown>(path: string, body: object = {}) =>
  api<T>(path, {
    method: 'POST',
    headers: { 'content-type': 'application/json', 'idempotency-key': crypto.randomUUID() },
    body: JSON.stringify(body),
  });
