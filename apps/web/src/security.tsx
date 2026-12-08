import { authClient, Button, ErrorText, Field, Form, Loaded, text, TwoStepSetup, unwrap } from '@erp/ui';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';

type Result<T> = Promise<{ data: T; error: { message?: string } | null }>;

export function SecurityPage({ twoFactor }: { twoFactor: boolean }) {
  const client = useQueryClient();
  const refresh = () => client.invalidateQueries();
  const passkeys = useQuery({
    queryKey: ['auth.passkeys'],
    queryFn: () =>
      unwrap(
        authClient.passkey.listUserPasskeys() as unknown as Result<
          { id: string; name?: string; createdAt: string }[]
        >,
      ),
  });
  const sessions = useQuery({
    queryKey: ['auth.sessions'],
    queryFn: () =>
      unwrap(
        authClient.listSessions() as unknown as Result<
          { id: string; token: string; userAgent?: string; createdAt: string }[]
        >,
      ),
  });
  const change = useMutation({
    mutationFn: async (action: () => Result<unknown>) => unwrap(action()),
    onSuccess: refresh,
  });
  return (
    <section className="space-y-6">
      <h1 className="text-xl font-semibold">Security</h1>
      <ErrorText error={change.error} />

      <div className="space-y-2">
        <h2 className="font-semibold">Two-step sign-in</h2>
        {twoFactor ? <p>On.</p> : <TwoStepSetup onDone={refresh} />}
      </div>

      <div className="space-y-2">
        <h2 className="font-semibold">Passkeys</h2>
        <Loaded query={passkeys}>
          {(items) =>
            items.length ? (
              <ul>
                {items.map((p) => (
                  <li key={p.id} className="flex items-center gap-2">
                    {p.name ?? 'Passkey'} added {new Date(p.createdAt).toLocaleDateString()}
                    <Button
                      onClick={() =>
                        change.mutate(() => authClient.passkey.deletePasskey({ id: p.id }) as Result<unknown>)
                      }
                    >
                      Delete
                    </Button>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="text-muted">No passkeys yet.</p>
            )
          }
        </Loaded>
        <Button
          disabled={change.isPending}
          onClick={() =>
            change.mutate(async () => (await authClient.passkey.addPasskey()) as Awaited<Result<unknown>>)
          }
        >
          Add a passkey
        </Button>
      </div>

      <div className="space-y-2">
        <h2 className="font-semibold">Signed-in devices</h2>
        <Loaded query={sessions}>
          {(items) => (
            <ul>
              {items.map((s) => (
                <li key={s.id} className="flex items-center gap-2">
                  {s.userAgent || 'Unknown device'}, since {new Date(s.createdAt).toLocaleString()}
                  <Button
                    onClick={() =>
                      change.mutate(() => authClient.revokeSession({ token: s.token }) as Result<unknown>)
                    }
                  >
                    Sign out
                  </Button>
                </li>
              ))}
            </ul>
          )}
        </Loaded>
      </div>

      <div className="space-y-2">
        <h2 className="font-semibold">Change password</h2>
        <Form
          submit="Change password"
          done="Password changed. Other devices were signed out."
          action={(data) =>
            unwrap(
              authClient.changePassword({
                currentPassword: text(data, 'current'),
                newPassword: text(data, 'next'),
                revokeOtherSessions: true,
              }),
            )
          }
        >
          <Field label="Current password" name="current" type="password" autoComplete="current-password" />
          <Field
            label="New password"
            name="next"
            type="password"
            minLength={10}
            autoComplete="new-password"
          />
        </Form>
      </div>
    </section>
  );
}
