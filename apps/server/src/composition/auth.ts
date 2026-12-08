import { cimd } from '@better-auth/cimd';
import { fetchClientMetadataResource } from '@better-auth/cimd/node';
import { mcp } from '@better-auth/mcp';
import { passkey } from '@better-auth/passkey';
import { betterAuth } from 'better-auth';
import { haveIBeenPwned, jwt, twoFactor } from 'better-auth/plugins';
import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import type { Redis } from 'ioredis';
import type { Pool } from 'pg';
import type { Mail } from '../kernel/mail.js';

export interface AuthOptions {
  pool: Pool;
  redis: Redis;
  url: string;
  secret: string;
  send: (mail: Mail) => Promise<unknown>;
  breachCheck: boolean;
  rateLimit?: boolean;
  /** Lets outside AI apps sign people in. Off for the admin service. */
  oauth: boolean;
  /** Tests replace the network read of a client's metadata document. */
  fetchClientMetadata?: typeof fetchClientMetadataResource;
}

/** One token is for one business: the one active when the person approved. */
async function businessFor(pool: Pool, userId: string, active: unknown): Promise<string | undefined> {
  const { rows } = await pool.query<{ tenant_id: string }>('select tenant_id from app.my_tenants($1)', [
    userId,
  ]);
  return (rows.find((r) => r.tenant_id === active) ?? (rows.length === 1 ? rows[0] : undefined))?.tenant_id;
}

const oauthPlugins = (o: AuthOptions) =>
  [
    jwt(),
    mcp({
      loginPage: '/connect',
      consentPage: '/consent',
      resource: `${o.url}/mcp`,
      scopes: ['openid', 'offline_access', 'erp:read', 'erp:write'],
      accessTokenExpiresIn: 900,
      // with several businesses and none chosen, the person picks one before being asked to allow the app
      postLogin: {
        page: '/connect',
        shouldRedirect: async ({ user, session }) =>
          !(await businessFor(o.pool, user.id, session.activeTenantId)),
        consentReferenceId: ({ user, session }) => businessFor(o.pool, user.id, session.activeTenantId),
      },
      customAccessTokenClaims: ({ referenceId }) => ({ tenant: referenceId }),
    }),
    cimd({
      fetchClientMetadataResource: o.fetchClientMetadata ?? fetchClientMetadataResource,
      metadataProfile: 'mcp-2026-07-28',
    }),
  ] as const;

export function createAuth(o: AuthOptions) {
  const link = (to: string, subject: string, url: string) =>
    o.send({ to, subject, text: `${subject}:\n\n${url}\n\nIf you did not ask for this, ignore this email.` });
  return betterAuth({
    appName: 'ERP',
    database: o.pool,
    baseURL: o.url,
    secret: o.secret,
    trustedOrigins: [o.url],
    telemetry: { enabled: false },
    advanced: { database: { generateId: 'uuid' }, ipAddress: { ipAddressHeaders: ['x-forwarded-for'] } },
    user: {
      modelName: 'app_user',
      fields: { emailVerified: 'email_verified', createdAt: 'created_at', updatedAt: 'updated_at' },
    },
    session: {
      modelName: 'auth_session',
      additionalFields: { activeTenantId: { type: 'string', required: false, input: false } },
    },
    account: { modelName: 'auth_account' },
    verification: { modelName: 'auth_verification' },
    emailAndPassword: {
      enabled: true,
      minPasswordLength: 10,
      requireEmailVerification: true,
      revokeSessionsOnPasswordReset: true,
      sendResetPassword: async ({ user, url }) => void (await link(user.email, 'Reset your password', url)),
    },
    emailVerification: {
      sendOnSignUp: true,
      sendOnSignIn: true,
      autoSignInAfterVerification: true,
      sendVerificationEmail: async ({ user, url }) =>
        void (await link(user.email, 'Confirm your email', url)),
    },
    rateLimit: {
      enabled: o.rateLimit ?? true,
      // shared across api replicas, counted in one atomic step
      customStorage: {
        consume: async (key, rule) => {
          const name = `auth-limit:${key}`;
          const used = await o.redis.incr(name);
          if (used === 1) await o.redis.expire(name, rule.window);
          if (used <= rule.max) return { allowed: true, retryAfter: null };
          return { allowed: false, retryAfter: Math.max(await o.redis.ttl(name), 1) };
        },
      },
    },
    plugins: [
      // typed as always present, so the other plugins keep their types
      ...(o.oauth ? oauthPlugins(o) : ([] as unknown as ReturnType<typeof oauthPlugins>)),
      twoFactor({
        issuer: 'ERP',
        schema: {
          user: { fields: { twoFactorEnabled: 'two_factor_enabled' } },
          twoFactor: { modelName: 'auth_two_factor' },
        },
      }),
      passkey({
        rpID: new URL(o.url).hostname,
        rpName: 'ERP',
        origin: o.url,
        schema: { passkey: { modelName: 'auth_passkey' } },
      }),
      // an empty path list switches the check off, for tests and offline development
      haveIBeenPwned(o.breachCheck ? {} : { paths: [] }),
    ],
  });
}

export type Auth = ReturnType<typeof createAuth>;

export const headersOf = (request: FastifyRequest): Headers => {
  const headers = new Headers();
  for (const [name, value] of Object.entries(request.headers)) {
    for (const v of [value].flat()) if (v !== undefined) headers.append(name, v);
  }
  return headers;
};

/** Hands /api/auth/* to the auth library. */
export function authRoutes(server: FastifyInstance, auth: Auth, url: string): void {
  // the token endpoint takes a form post; the Nest server already reads forms, plain Fastify does not
  if (!server.hasContentTypeParser('application/x-www-form-urlencoded')) {
    server.addContentTypeParser('application/x-www-form-urlencoded', { parseAs: 'string' }, (_, body, done) =>
      done(null, body),
    );
  }
  server.route({
    method: ['GET', 'POST'],
    url: '/api/auth/*',
    handler: (request, reply) => forward(auth, url, request, reply),
  });
  // discovery documents live at the root of the site
  server.get('/.well-known/*', (request, reply) => forward(auth, url, request, reply));
}

async function forward(auth: Auth, url: string, request: FastifyRequest, reply: FastifyReply) {
  // hand the body on in the form it arrived, whichever parser read it
  const form = request.headers['content-type']?.startsWith('application/x-www-form-urlencoded');
  const body =
    typeof request.body === 'string'
      ? request.body
      : !request.body
        ? ''
        : form
          ? new URLSearchParams(request.body as Record<string, string>).toString()
          : JSON.stringify(request.body);
  const response = await auth.handler(
    new Request(new URL(request.url, url), {
      method: request.method,
      headers: headersOf(request),
      ...(body ? { body } : {}),
    }),
  );
  reply.status(response.status);
  for (const [name, value] of response.headers) if (name !== 'set-cookie') reply.header(name, value);
  const cookies = response.headers.getSetCookie();
  if (cookies.length) reply.header('set-cookie', cookies);
  return reply.send(response.body ? Buffer.from(await response.arrayBuffer()) : null);
}
