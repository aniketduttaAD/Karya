import { describe, expect, it } from 'vitest';
import { authRoutes, type Auth } from '../src/composition/auth.js';
import { serve } from '../src/kernel/http.js';

// The deployed server is Nest on Fastify, which differs from a bare Fastify in what it already registers.
describe('sign-in routes on the real server', () => {
  it('starts, and passes form and JSON bodies through unchanged', async () => {
    const echo = { handler: async (r: Request) => new Response(await r.text()) } as unknown as Auth;
    const app = await serve({
      port: 0,
      ready: async () => {},
      setup: (server) => authRoutes(server, echo, 'http://app.test'),
    });
    const base = (await app.getUrl()).replace('[::1]', 'localhost');
    const send = async (type: string, body: string) =>
      (await fetch(`${base}/api/auth/x`, { method: 'POST', headers: { 'content-type': type }, body })).text();
    expect(await send('application/x-www-form-urlencoded', 'grant_type=code&code=a%2Bb')).toBe(
      'grant_type=code&code=a%2Bb',
    );
    expect(await send('application/json', '{"a":1}')).toBe('{"a":1}');
    await app.close();
  });
});
