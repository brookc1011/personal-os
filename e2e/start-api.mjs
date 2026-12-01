// Starts `wrangler dev` for the e2e run with a fresh, throwaway Durable Object store.
// Usage: node e2e/start-api.mjs <port> <comma-separated allowed emails>
// No .dev.vars is read or needed: the vars local dev relies on are passed here.
import { spawn } from 'node:child_process';
import { mkdirSync, rmSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';

const [port, emails] = process.argv.slice(2);
if (!port || !emails) {
  console.error('usage: node e2e/start-api.mjs <port> <emails>');
  process.exit(2);
}

const state = '.wrangler/e2e-state';
rmSync(state, { recursive: true, force: true });
// wrangler.jsonc serves static assets from dist/; an empty folder is enough for /api/*.
mkdirSync('dist', { recursive: true });

const wrangler = join(dirname(createRequire(import.meta.url).resolve('wrangler/package.json')), 'bin', 'wrangler.js');
const child = spawn(
  process.execPath,
  [
    wrangler, 'dev',
    '--port', port,
    '--ip', '127.0.0.1',
    '--persist-to', state,
    '--var', 'DEV_AUTH:true',
    '--var', `ALLOWED_EMAILS:${emails}`,
    '--show-interactive-dev-session=false',
  ],
  { stdio: 'inherit', env: { ...process.env, WRANGLER_SEND_METRICS: 'false' } },
);
child.on('exit', (code) => process.exit(code ?? 0));
for (const sig of ['SIGINT', 'SIGTERM']) process.on(sig, () => child.kill(sig));
