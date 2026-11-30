// API entry point. Only /api/* reaches this code; everything else is a static file from dist/.
import { authenticate, type AuthEnv } from './auth';

export { Workspace } from './workspace';

type AppEnv = Env & AuthEnv;

const MAX_BODY_BYTES = 1_000_000;

function json(body: unknown, status = 200): Response {
  return raw(JSON.stringify(body), status);
}

function raw(text: string, status: number): Response {
  return new Response(text, { status, headers: { 'content-type': 'application/json', 'cache-control': 'no-store' } });
}

export default {
  async fetch(req: Request, env: AppEnv): Promise<Response> {
    const url = new URL(req.url);
    if (!url.pathname.startsWith('/api/')) return json({ error: 'not found' }, 404);

    const auth = await authenticate(req, env);
    if (!auth.ok) return json({ error: auth.error }, auth.status);

    // M1: each person has their own workspace, named by their email.
    const stub = env.WORKSPACE.get(env.WORKSPACE.idFromName(`user:${auth.email}`));

    if (url.pathname === '/api/me' && req.method === 'GET') return json({ email: auth.email });

    // Sign-in bounce. The service worker answers page loads from cache, so the app
    // sends an expired session here instead: /api/* always reaches the network,
    // Access shows its login, and once signed in this returns to the app.
    if (url.pathname === '/api/signin' && req.method === 'GET') {
      return new Response(null, { status: 302, headers: { location: '/', 'cache-control': 'no-store' } });
    }

    if (url.pathname === '/api/sync' && req.method === 'POST') {
      const text = await req.text();
      if (text.length > MAX_BODY_BYTES) return json({ error: 'request too large' }, 413);
      let body: unknown;
      try {
        body = JSON.parse(text);
      } catch {
        return json({ error: 'body is not JSON' }, 400);
      }
      const result = await stub.sync(auth.email, body);
      return raw(result.json, result.status);
    }

    if (url.pathname === '/api/export' && req.method === 'GET') {
      const result = await stub.exportAll(auth.email);
      const res = raw(result.json, result.status);
      if (result.status === 200) {
        const day = new Date().toISOString().slice(0, 10);
        res.headers.set('content-disposition', `attachment; filename="personal-os-export-${day}.json"`);
      }
      return res;
    }

    return json({ error: 'not found' }, 404);
  },
} satisfies ExportedHandler<AppEnv>;
