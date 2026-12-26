import { describe, expect, it } from 'vitest';
import { SignJWT, exportJWK, generateKeyPair, createLocalJWKSet } from 'jose';
import { parseDevToken, verifyFirebaseIdToken } from '../src';

describe('verifyFirebaseIdToken', () => {
  it('accepts a token for this project and rejects another project', async () => {
    const { publicKey, privateKey } = await generateKeyPair('RS256');
    const jwk = { ...(await exportJWK(publicKey)), kid: 'k1', alg: 'RS256' };
    const keys = createLocalJWKSet({ keys: [jwk] });
    const sign = (aud: string) =>
      new SignJWT({ email: 'a@b.in' })
        .setProtectedHeader({ alg: 'RS256', kid: 'k1' })
        .setIssuer(`https://securetoken.google.com/${aud}`)
        .setAudience(aud)
        .setSubject('uid123')
        .setIssuedAt()
        .setExpirationTime('1h')
        .sign(privateKey);
    await expect(verifyFirebaseIdToken(await sign('atithi'), 'atithi', keys)).resolves.toMatchObject({ uid: 'uid123', email: 'a@b.in' });
    await expect(verifyFirebaseIdToken(await sign('other'), 'atithi', keys)).rejects.toThrow();
  });
});

describe('parseDevToken', () => {
  it('parses only the dev format', () => {
    expect(parseDevToken('dev:owner1:o@x.in')).toEqual({ uid: 'owner1', email: 'o@x.in', name: 'o', emailVerified: true });
    expect(parseDevToken('eyJhbGciOi')).toBeNull();
  });
});
