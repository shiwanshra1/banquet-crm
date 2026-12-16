import { SignJWT, createRemoteJWKSet, importPKCS8, jwtVerify } from "jose";
import { hasPermission, type PortalPermission, type UserRole } from "@atithiflow/shared";

const FIREBASE_JWKS = createRemoteJWKSet(
  new URL("https://www.googleapis.com/service_accounts/v1/jwk/securetoken@system.gserviceaccount.com"),
);

export interface AuthContext {
  uid: string;
  orgId: string;
  role: UserRole;
  staffId?: string;
}

/**
 * Verifies a Firebase ID token using Google's public JWKS (zero-cost on Cloudflare Workers).
 */
export async function verifyFirebaseToken(token: string, projectId: string): Promise<AuthContext> {
  const { payload } = await jwtVerify(token, FIREBASE_JWKS, {
    issuer: `https://securetoken.google.com/${projectId}`,
    audience: projectId,
  });

  const uid = typeof payload.sub === "string" ? payload.sub : "";
  const orgId = typeof payload["orgId"] === "string" ? payload["orgId"] : "demo-org";
  const role = (typeof payload["role"] === "string" ? payload["role"] : "staff") as UserRole;
  const staffId = typeof payload["staffId"] === "string" ? payload["staffId"] : undefined;

  if (!uid) throw new Error("Invalid Firebase token: missing subject");
  return { uid, orgId, role, staffId };
}

/**
 * Mints a Firebase custom token for NFC / WebAuthn / QR employee tap-in flows without Firebase Phone Auth.
 */
export async function mintStaffCustomToken(params: {
  serviceAccountEmail: string;
  privateKeyPem: string;
  uid: string;
  orgId: string;
  role: UserRole;
  staffId: string;
}): Promise<string> {
  const privateKey = await importPKCS8(params.privateKeyPem, "RS256");
  const now = Math.floor(Date.now() / 1000);

  return new SignJWT({
    uid: params.uid,
    claims: { orgId: params.orgId, role: params.role, staffId: params.staffId },
  })
    .setProtectedHeader({ alg: "RS256" })
    .setIssuer(params.serviceAccountEmail)
    .setSubject(params.serviceAccountEmail)
    .setAudience("https://identitytoolkit.googleapis.com/google.identity.identitytoolkit.v1.IdentityToolkit")
    .setIssuedAt(now)
    .setExpirationTime(now + 3600)
    .sign(privateKey);
}

export function assertPermission(auth: AuthContext, permission: PortalPermission): void {
  if (!hasPermission(auth.role, permission)) {
    throw new Error(`Forbidden: role "${auth.role}" lacks "${permission}" permission`);
  }
}
export * from "./firestore";
