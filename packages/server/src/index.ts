import { createRemoteJWKSet, jwtVerify, type JWTVerifyGetKey } from 'jose';

export interface Caller {
  uid: string;
  email?: string;
  name?: string;
  /** The sign-in provider confirmed that this person owns the email. */
  emailVerified?: boolean;
}

const GOOGLE_JWKS = 'https://www.googleapis.com/service_accounts/v1/jwk/securetoken@system.gserviceaccount.com';
let jwks: JWTVerifyGetKey | undefined;

/**
 * Verifies a Firebase Auth ID token on Cloudflare Workers with Google's public keys (free, no Admin SDK).
 * `keys` is injectable for tests.
 */
export async function verifyFirebaseIdToken(token: string, projectId: string, keys?: JWTVerifyGetKey): Promise<Caller> {
  jwks ??= createRemoteJWKSet(new URL(GOOGLE_JWKS));
  const { payload } = await jwtVerify(token, keys ?? jwks, {
    issuer: `https://securetoken.google.com/${projectId}`,
    audience: projectId,
    algorithms: ['RS256'],
  });
  if (typeof payload.sub !== 'string' || !payload.sub) throw new Error('Token has no subject');
  return {
    uid: payload.sub,
    email: typeof payload.email === 'string' ? payload.email : undefined,
    name: typeof payload.name === 'string' ? payload.name : undefined,
    ...(payload.email_verified === true ? { emailVerified: true } : {}),
  };
}

/** Local development only: `Bearer dev:<uid>:<email>`. The API refuses it unless AUTH_DEV_BYPASS=1. */
export function parseDevToken(token: string): Caller | null {
  const m = /^dev:([\w-]{3,64}):([^:\s]+@[^:\s]+)$/.exec(token);
  return m ? { uid: m[1]!, email: m[2]!, name: m[2]!.split('@')[0], emailVerified: true } : null;
}
