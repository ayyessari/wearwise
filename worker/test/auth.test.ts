import { exportJWK, generateKeyPair, SignJWT } from 'jose';
import { beforeAll, describe, expect, it, vi } from 'vitest';
import { verifyUser } from '../src/index';

const SUPABASE_URL = 'https://example-project.supabase.co';
const ISSUER = `${SUPABASE_URL}/auth/v1`;
const env = { SUPABASE_URL, ALLOWED_ORIGINS: 'http://localhost:5173', ANTHROPIC_API_KEY: 'unused' };

let projectKey: CryptoKey;
let attackerKey: CryptoKey;

beforeAll(async () => {
  const project = await generateKeyPair('ES256', { extractable: true });
  projectKey = project.privateKey;
  attackerKey = (await generateKeyPair('ES256')).privateKey;
  const jwk = { ...(await exportJWK(project.publicKey)), kid: 'k1', alg: 'ES256', use: 'sig' };
  // Serve the project's public key as Supabase's JWKS endpoint would.
  vi.stubGlobal('fetch', async (url: string | URL | Request) => {
    expect(String(url instanceof Request ? url.url : url)).toBe(`${ISSUER}/.well-known/jwks.json`);
    return new Response(JSON.stringify({ keys: [jwk] }), { headers: { 'Content-Type': 'application/json' } });
  });
});

async function token(opts: { key?: CryptoKey; iss?: string; aud?: string; role?: string; exp?: string | number } = {}) {
  return new SignJWT({ role: opts.role ?? 'authenticated' })
    .setProtectedHeader({ alg: 'ES256', kid: 'k1' })
    .setSubject('user-123')
    .setIssuer(opts.iss ?? ISSUER)
    .setAudience(opts.aud ?? 'authenticated')
    .setIssuedAt()
    .setExpirationTime(opts.exp ?? '1h')
    .sign(opts.key ?? projectKey);
}

const req = (t?: string) => new Request('https://api.test/daily', { headers: t ? { Authorization: `Bearer ${t}` } : {} });

describe('verifyUser', () => {
  it('accepts a valid Supabase session token', async () => {
    expect(await verifyUser(req(await token()), env)).toBe('user-123');
  });
  it('rejects a missing token', async () => {
    expect(await verifyUser(req(), env)).toBeNull();
  });
  it('rejects a token signed by another key', async () => {
    expect(await verifyUser(req(await token({ key: attackerKey })), env)).toBeNull();
  });
  it('rejects a token from another project', async () => {
    expect(await verifyUser(req(await token({ iss: 'https://other.supabase.co/auth/v1' })), env)).toBeNull();
  });
  it('rejects an expired token', async () => {
    expect(await verifyUser(req(await token({ exp: Math.floor(Date.now() / 1000) - 60 })), env)).toBeNull();
  });
  it('rejects the anonymous (non-signed-in) role', async () => {
    expect(await verifyUser(req(await token({ role: 'anon', aud: 'authenticated' })), env)).toBeNull();
  });
});
