// Identity for every /api request (D-004).
// Production: Cloudflare Access sits in front of the site and adds a signed JWT
// (Cf-Access-Jwt-Assertion). We still verify it here: signature against Access's
// published keys, audience, issuer and expiry, then the email allow-list.
// Local dev and tests: DEV_AUTH="true" accepts an X-Test-Email header, but only
// on localhost, so a misconfigured production deploy cannot be opened with it.

export interface AuthEnv {
  DEV_AUTH?: string;
  ACCESS_TEAM_DOMAIN?: string;
  ACCESS_AUD?: string;
  ALLOWED_EMAILS?: string;
}

export type AuthResult = { ok: true; email: string } | { ok: false; status: 401 | 403; error: string };

interface Jwk {
  kid?: string;
  kty: string;
  n?: string;
  e?: string;
  alg?: string;
}

export type CertFetcher = (url: string) => Promise<{ keys: Jwk[] }>;

const defaultFetcher: CertFetcher = async (url) => {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`certs fetch failed: ${res.status}`);
  return (await res.json()) as { keys: Jwk[] };
};

let certCache: { url: string; keys: Jwk[]; at: number } | null = null;
const CERT_TTL_MS = 10 * 60 * 1000;

export function clearCertCache(): void {
  certCache = null;
}

function b64urlToBytes(s: string): Uint8Array {
  const pad = s.length % 4 === 0 ? '' : '='.repeat(4 - (s.length % 4));
  const bin = atob(s.replace(/-/g, '+').replace(/_/g, '/') + pad);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

function decodeJson(part: string): Record<string, unknown> | null {
  try {
    const v = JSON.parse(new TextDecoder().decode(b64urlToBytes(part)));
    return v && typeof v === 'object' ? (v as Record<string, unknown>) : null;
  } catch {
    return null;
  }
}

async function keysFor(team: string, kid: string, fetcher: CertFetcher, nowMs: number): Promise<Jwk | undefined> {
  const url = `${team}/cdn-cgi/access/certs`;
  const fresh = certCache && certCache.url === url && nowMs - certCache.at < CERT_TTL_MS;
  let key = fresh ? certCache!.keys.find((k) => k.kid === kid) : undefined;
  if (!key) {
    // Unknown key id: Access may have rotated keys. Refetch once.
    const { keys } = await fetcher(url);
    certCache = { url, keys, at: nowMs };
    key = keys.find((k) => k.kid === kid);
  }
  return key;
}

function allowed(env: AuthEnv, email: string): boolean {
  const list = (env.ALLOWED_EMAILS ?? '')
    .split(',')
    .map((s) => s.trim().toLowerCase())
    .filter(Boolean);
  return list.includes(email);
}

function isLocalHost(hostname: string): boolean {
  return hostname === 'localhost' || hostname === '127.0.0.1' || hostname === '[::1]';
}

export async function verifyAccessJwt(
  token: string,
  env: AuthEnv,
  fetcher: CertFetcher = defaultFetcher,
  nowMs: number = Date.now(),
): Promise<{ email: string } | null> {
  const team = (env.ACCESS_TEAM_DOMAIN ?? '').replace(/\/+$/, '');
  if (!team || !env.ACCESS_AUD) return null;
  const parts = token.split('.');
  if (parts.length !== 3) return null;
  const header = decodeJson(parts[0]);
  const claims = decodeJson(parts[1]);
  if (!header || !claims || header.alg !== 'RS256' || typeof header.kid !== 'string') return null;

  let jwk: Jwk | undefined;
  try {
    jwk = await keysFor(team, header.kid, fetcher, nowMs);
  } catch {
    return null;
  }
  if (!jwk || jwk.kty !== 'RSA') return null;

  try {
    const key = await crypto.subtle.importKey(
      'jwk',
      { kty: 'RSA', n: jwk.n, e: jwk.e, alg: 'RS256', ext: true },
      { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' },
      false,
      ['verify'],
    );
    const ok = await crypto.subtle.verify(
      'RSASSA-PKCS1-v1_5',
      key,
      b64urlToBytes(parts[2]),
      new TextEncoder().encode(`${parts[0]}.${parts[1]}`),
    );
    if (!ok) return null;
  } catch {
    return null;
  }

  const now = Math.floor(nowMs / 1000);
  const aud = Array.isArray(claims.aud) ? claims.aud : [claims.aud];
  if (!aud.includes(env.ACCESS_AUD)) return null;
  if (claims.iss !== team) return null;
  if (typeof claims.exp !== 'number' || claims.exp <= now) return null;
  if (typeof claims.nbf === 'number' && claims.nbf > now + 60) return null;
  if (typeof claims.email !== 'string' || !claims.email) return null;
  return { email: claims.email.trim().toLowerCase() };
}

export async function authenticate(
  req: Request,
  env: AuthEnv,
  fetcher: CertFetcher = defaultFetcher,
  nowMs: number = Date.now(),
): Promise<AuthResult> {
  const url = new URL(req.url);
  let email: string | null = null;

  if (env.DEV_AUTH === 'true') {
    if (!isLocalHost(url.hostname)) return { ok: false, status: 403, error: 'dev sign-in is only allowed on localhost' };
    email = req.headers.get('X-Test-Email')?.trim().toLowerCase() || null;
  } else {
    const token = req.headers.get('Cf-Access-Jwt-Assertion');
    if (token) email = (await verifyAccessJwt(token, env, fetcher, nowMs))?.email ?? null;
  }

  if (!email) return { ok: false, status: 401, error: 'unauthenticated' };
  if (!allowed(env, email)) return { ok: false, status: 403, error: 'forbidden' };
  return { ok: true, email };
}
