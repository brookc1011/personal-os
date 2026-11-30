import { beforeEach, describe, expect, it } from 'vitest';
import { authenticate, clearCertCache, verifyAccessJwt, type AuthEnv, type CertFetcher } from '../worker/auth';

const TEAM = 'https://example-team.cloudflareaccess.com';
const AUD = 'test-aud-tag';
const NOW_MS = Date.UTC(2026, 10, 30, 12, 0, 0);
const NOW = Math.floor(NOW_MS / 1000);

const env: AuthEnv = { ACCESS_TEAM_DOMAIN: TEAM, ACCESS_AUD: AUD, ALLOWED_EMAILS: 'Owner@Example.test, other@example.test', DEV_AUTH: 'false' };

function b64url(bytes: Uint8Array | string): string {
  const b = typeof bytes === 'string' ? new TextEncoder().encode(bytes) : bytes;
  let s = '';
  b.forEach((x) => (s += String.fromCharCode(x)));
  return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

async function keypair(kid: string) {
  const kp = (await crypto.subtle.generateKey(
    { name: 'RSASSA-PKCS1-v1_5', modulusLength: 2048, publicExponent: new Uint8Array([1, 0, 1]), hash: 'SHA-256' },
    true,
    ['sign', 'verify'],
  )) as CryptoKeyPair;
  const jwk = (await crypto.subtle.exportKey('jwk', kp.publicKey)) as JsonWebKey;
  return { kid, privateKey: kp.privateKey, jwk: { kid, kty: 'RSA', n: jwk.n, e: jwk.e, alg: 'RS256' } };
}

async function sign(privateKey: CryptoKey, kid: string, claims: Record<string, unknown>): Promise<string> {
  const head = b64url(JSON.stringify({ alg: 'RS256', kid, typ: 'JWT' }));
  const body = b64url(JSON.stringify(claims));
  const sig = await crypto.subtle.sign('RSASSA-PKCS1-v1_5', privateKey, new TextEncoder().encode(`${head}.${body}`));
  return `${head}.${body}.${b64url(new Uint8Array(sig))}`;
}

const good = { aud: [AUD], iss: TEAM, exp: NOW + 600, nbf: NOW - 10, email: 'owner@example.test' };

let key: Awaited<ReturnType<typeof keypair>>;
let fetcher: CertFetcher;
let fetches: number;

beforeEach(async () => {
  clearCertCache();
  key = await keypair('k1');
  fetches = 0;
  fetcher = async (url) => {
    fetches++;
    expect(url).toBe(`${TEAM}/cdn-cgi/access/certs`);
    return { keys: [key.jwk] };
  };
});

const req = (headers: Record<string, string>, host = 'pos.example.com') => new Request(`https://${host}/api/sync`, { headers });

describe('Access JWT', () => {
  it('accepts a valid token and normalises the email', async () => {
    const token = await sign(key.privateKey, 'k1', { ...good, email: 'Owner@Example.test' });
    expect(await verifyAccessJwt(token, env, fetcher, NOW_MS)).toEqual({ email: 'owner@example.test' });
  });

  it.each([
    ['wrong audience', { aud: ['other'] }],
    ['wrong issuer', { iss: 'https://evil.cloudflareaccess.com' }],
    ['expired', { exp: NOW - 1 }],
    ['not yet valid', { nbf: NOW + 3600 }],
    ['no email', { email: '' }],
  ])('rejects a token with %s', async (_label, patch) => {
    const token = await sign(key.privateKey, 'k1', { ...good, ...patch });
    expect(await verifyAccessJwt(token, env, fetcher, NOW_MS)).toBeNull();
  });

  it('rejects a token signed by a different key', async () => {
    const other = await keypair('k1');
    const token = await sign(other.privateKey, 'k1', good);
    expect(await verifyAccessJwt(token, env, fetcher, NOW_MS)).toBeNull();
  });

  it('rejects a tampered payload', async () => {
    const token = await sign(key.privateKey, 'k1', good);
    const [h, , s] = token.split('.');
    const forged = `${h}.${b64url(JSON.stringify({ ...good, email: 'other@example.test' }))}.${s}`;
    expect(await verifyAccessJwt(forged, env, fetcher, NOW_MS)).toBeNull();
  });

  it('rejects alg none and garbage', async () => {
    const none = `${b64url(JSON.stringify({ alg: 'none', kid: 'k1' }))}.${b64url(JSON.stringify(good))}.`;
    expect(await verifyAccessJwt(none, env, fetcher, NOW_MS)).toBeNull();
    expect(await verifyAccessJwt('not.a.jwt', env, fetcher, NOW_MS)).toBeNull();
  });

  it('caches keys and refetches once when the key id is unknown (rotation)', async () => {
    const t1 = await sign(key.privateKey, 'k1', good);
    await verifyAccessJwt(t1, env, fetcher, NOW_MS);
    await verifyAccessJwt(t1, env, fetcher, NOW_MS);
    expect(fetches).toBe(1);
    const rotated = await keypair('k2');
    key = rotated;
    const t2 = await sign(rotated.privateKey, 'k2', good);
    expect(await verifyAccessJwt(t2, env, fetcher, NOW_MS)).toEqual({ email: 'owner@example.test' });
    expect(fetches).toBe(2);
  });

  it('fails closed when Access is not configured', async () => {
    const token = await sign(key.privateKey, 'k1', good);
    expect(await verifyAccessJwt(token, { ...env, ACCESS_AUD: '' }, fetcher, NOW_MS)).toBeNull();
  });
});

describe('authenticate', () => {
  it('401 with no identity', async () => {
    expect(await authenticate(req({}), env, fetcher, NOW_MS)).toEqual({ ok: false, status: 401, error: 'unauthenticated' });
  });

  it('403 for a valid identity that is not on the allow-list', async () => {
    const token = await sign(key.privateKey, 'k1', { ...good, email: 'stranger@example.test' });
    expect(await authenticate(req({ 'Cf-Access-Jwt-Assertion': token }), env, fetcher, NOW_MS)).toMatchObject({ ok: false, status: 403 });
  });

  it('accepts an allowed identity', async () => {
    const token = await sign(key.privateKey, 'k1', good);
    expect(await authenticate(req({ 'Cf-Access-Jwt-Assertion': token }), env, fetcher, NOW_MS)).toEqual({ ok: true, email: 'owner@example.test' });
  });

  it('ignores the test header in production mode', async () => {
    expect(await authenticate(req({ 'X-Test-Email': 'owner@example.test' }), env, fetcher, NOW_MS)).toMatchObject({ status: 401 });
  });

  it('dev sign-in works on localhost only', async () => {
    const dev = { ...env, DEV_AUTH: 'true' };
    expect(await authenticate(req({ 'X-Test-Email': 'owner@example.test' }, 'localhost:8787'), dev)).toEqual({ ok: true, email: 'owner@example.test' });
    expect(await authenticate(req({ 'X-Test-Email': 'owner@example.test' }), dev)).toMatchObject({ ok: false, status: 403 });
  });

  it('an empty allow-list lets nobody in', async () => {
    const dev = { ...env, DEV_AUTH: 'true', ALLOWED_EMAILS: '' };
    expect(await authenticate(req({ 'X-Test-Email': 'owner@example.test' }, 'localhost'), dev)).toMatchObject({ status: 403 });
  });
});
