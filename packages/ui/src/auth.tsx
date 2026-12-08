import { passkeyClient } from '@better-auth/passkey/client';
import { useMutation } from '@tanstack/react-query';
import { createAuthClient } from 'better-auth/client';
import { twoFactorClient } from 'better-auth/client/plugins';
import { useState } from 'react';
import { Button, ErrorText, Field, Form, text } from './components.js';

export const authClient = createAuthClient({ plugins: [twoFactorClient(), passkeyClient()] });

/** The auth library returns errors instead of throwing them. */
export async function unwrap<T>(
  call: Promise<{ data: T; error: { message?: string | undefined } | null }>,
): Promise<T> {
  const { data, error } = await call;
  if (error) throw new Error(error.message ?? 'Something went wrong');
  return data;
}

type Mode = 'signin' | 'signup' | 'forgot' | 'code';

export function SignIn({ onDone, allowSignUp = false }: { onDone: () => unknown; allowSignUp?: boolean }) {
  const [mode, setMode] = useState<Mode>('signin');
  const passkey = useMutation({
    mutationFn: async () => {
      await unwrap(
        authClient.signIn.passkey() as Promise<{ data: unknown; error: { message?: string } | null }>,
      );
      await onDone();
    },
  });
  const link = (to: Mode, label: string) => (
    <button type="button" className="text-sm text-accent underline" onClick={() => setMode(to)}>
      {label}
    </button>
  );

  return (
    <section className="mx-auto max-w-sm space-y-4 p-6">
      {mode === 'signin' && (
        <>
          <h1 className="text-xl font-semibold">Sign in</h1>
          <Form
            key={mode}
            submit="Sign in"
            action={async (data) => {
              const result = await unwrap(
                authClient.signIn.email({ email: text(data, 'email'), password: text(data, 'password') }),
              );
              if ((result as { twoFactorRedirect?: boolean }).twoFactorRedirect) setMode('code');
              else await onDone();
            }}
          >
            <Field label="Email" name="email" type="email" autoComplete="username" />
            <Field label="Password" name="password" type="password" autoComplete="current-password" />
          </Form>
          <Button onClick={() => passkey.mutate()} disabled={passkey.isPending}>
            Sign in with a passkey
          </Button>
          <ErrorText error={passkey.error} />
          <p className="flex gap-4">
            {link('forgot', 'Forgot password?')}
            {allowSignUp && link('signup', 'Create an account')}
          </p>
        </>
      )}
      {mode === 'signup' && (
        <>
          <h1 className="text-xl font-semibold">Create an account</h1>
          <Form
            key={mode}
            submit="Create account"
            done="Check your email and open the link to confirm your address."
            action={(data) =>
              unwrap(
                authClient.signUp.email({
                  name: text(data, 'name'),
                  email: text(data, 'email'),
                  password: text(data, 'password'),
                  callbackURL: '/',
                }),
              )
            }
          >
            <Field label="Your name" name="name" autoComplete="name" />
            <Field label="Email" name="email" type="email" autoComplete="username" />
            <Field
              label="Password (10 characters or more)"
              name="password"
              type="password"
              minLength={10}
              autoComplete="new-password"
            />
          </Form>
          {link('signin', 'I already have an account')}
        </>
      )}
      {mode === 'forgot' && (
        <>
          <h1 className="text-xl font-semibold">Reset password</h1>
          <Form
            key={mode}
            submit="Email me a link"
            done="If that address has an account, a link is on its way."
            action={(data) =>
              unwrap(authClient.requestPasswordReset({ email: text(data, 'email'), redirectTo: '/reset' }))
            }
          >
            <Field label="Email" name="email" type="email" autoComplete="username" />
          </Form>
          {link('signin', 'Back to sign in')}
        </>
      )}
      {mode === 'code' && (
        <>
          <h1 className="text-xl font-semibold">Two-step sign-in</h1>
          <Form
            key={mode}
            submit="Continue"
            action={async (data) => {
              await unwrap(authClient.twoFactor.verifyTotp({ code: text(data, 'code') }));
              await onDone();
            }}
          >
            <Field
              label="6-digit code from your authenticator app"
              name="code"
              inputMode="numeric"
              autoComplete="one-time-code"
            />
          </Form>
          {link('signin', 'Back to sign in')}
        </>
      )}
    </section>
  );
}

export function TwoStepSetup({ onDone }: { onDone: () => unknown }) {
  const [setup, setSetup] = useState<{ totpURI: string; backupCodes: string[] }>();
  if (!setup) {
    return (
      <Form
        submit="Turn on two-step sign-in"
        action={async (data) =>
          setSetup(
            (await unwrap(
              authClient.twoFactor.enable({ password: text(data, 'password') }),
            )) as unknown as NonNullable<typeof setup>,
          )
        }
      >
        <Field label="Your password" name="password" type="password" autoComplete="current-password" />
      </Form>
    );
  }
  return (
    <div className="space-y-3">
      <p>
        Add this key to your authenticator app, or{' '}
        <a className="text-accent underline" href={setup.totpURI}>
          open it on this device
        </a>
        : <code className="break-all">{new URL(setup.totpURI).searchParams.get('secret')}</code>
      </p>
      <p>
        Keep these one-time backup codes somewhere safe:{' '}
        <code className="break-all">{setup.backupCodes.join(' ')}</code>
      </p>
      <Form
        submit="Confirm"
        action={async (data) => {
          await unwrap(authClient.twoFactor.verifyTotp({ code: text(data, 'code') }));
          await onDone();
        }}
      >
        <Field label="6-digit code" name="code" inputMode="numeric" autoComplete="one-time-code" />
      </Form>
    </div>
  );
}
