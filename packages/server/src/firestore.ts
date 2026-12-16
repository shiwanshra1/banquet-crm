import { SignJWT, importPKCS8 } from "jose";

export interface ServiceAccountConfig {
  projectId: string;
  clientEmail: string;
  privateKeyPem: string;
}

/**
 * Mints a short-lived Google OAuth2 access token using a Service Account (Cloudflare Worker compatible).
 */
export async function getGoogleAccessToken(sa: ServiceAccountConfig): Promise<string> {
  const key = await importPKCS8(sa.privateKeyPem, "RS256");
  const now = Math.floor(Date.now() / 1000);
  const assertion = await new SignJWT({
    scope: "https://www.googleapis.com/auth/datastore https://www.googleapis.com/auth/firebase.messaging",
  })
    .setProtectedHeader({ alg: "RS256" })
    .setIssuer(sa.clientEmail)
    .setSubject(sa.clientEmail)
    .setAudience("https://oauth2.googleapis.com/token")
    .setIssuedAt(now)
    .setExpirationTime(now + 3600)
    .sign(key);

  const res = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST",
    headers: { "content-type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      grant_type: "urn:ietf:params:oauth:grant-type:jwt-bearer",
      assertion,
    }),
  });
  if (!res.ok) {
    throw new Error(`Google OAuth token exchange failed (${res.status})`);
  }
  const data = (await res.json()) as { access_token: string };
  return data.access_token;
}

type FirestoreValue =
  | { stringValue: string }
  | { integerValue: string }
  | { doubleValue: number }
  | { booleanValue: boolean }
  | { nullValue: null }
  | { arrayValue: { values?: FirestoreValue[] } }
  | { mapValue: { fields?: Record<string, FirestoreValue> } };

export function toFirestoreValue(val: unknown): FirestoreValue {
  if (val === null || val === undefined) return { nullValue: null };
  if (typeof val === "string") return { stringValue: val };
  if (typeof val === "boolean") return { booleanValue: val };
  if (typeof val === "number") {
    return Number.isInteger(val) ? { integerValue: String(val) } : { doubleValue: val };
  }
  if (Array.isArray(val)) {
    return { arrayValue: { values: val.map(toFirestoreValue) } };
  }
  if (typeof val === "object") {
    const fields: Record<string, FirestoreValue> = {};
    for (const [k, v] of Object.entries(val as Record<string, unknown>)) {
      if (v !== undefined) fields[k] = toFirestoreValue(v);
    }
    return { mapValue: { fields } };
  }
  return { stringValue: String(val) };
}

export function fromFirestoreValue(val: FirestoreValue): unknown {
  if ("stringValue" in val) return val.stringValue;
  if ("integerValue" in val) return Number(val.integerValue);
  if ("doubleValue" in val) return val.doubleValue;
  if ("booleanValue" in val) return val.booleanValue;
  if ("nullValue" in val) return null;
  if ("arrayValue" in val) return (val.arrayValue.values ?? []).map(fromFirestoreValue);
  if ("mapValue" in val) {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(val.mapValue.fields ?? {})) {
      out[k] = fromFirestoreValue(v);
    }
    return out;
  }
  return null;
}

export async function firestoreUpsertDocument(
  sa: ServiceAccountConfig,
  accessToken: string,
  docPath: string,
  data: Record<string, unknown>,
): Promise<void> {
  const url = `https://firestore.googleapis.com/v1/projects/${sa.projectId}/databases/(default)/documents/${docPath}`;
  const fields: Record<string, FirestoreValue> = {};
  for (const [k, v] of Object.entries(data)) {
    if (v !== undefined) fields[k] = toFirestoreValue(v);
  }
  const res = await fetch(url, {
    method: "PATCH",
    headers: {
      authorization: `Bearer ${accessToken}`,
      "content-type": "application/json",
    },
    body: JSON.stringify({ fields }),
  });
  if (!res.ok) {
    throw new Error(`Firestore upsert failed (${res.status}) at ${docPath}`);
  }
}

export async function firestoreListCollection<T>(
  sa: ServiceAccountConfig,
  accessToken: string,
  collectionPath: string,
): Promise<T[]> {
  const url = `https://firestore.googleapis.com/v1/projects/${sa.projectId}/databases/(default)/documents/${collectionPath}?pageSize=100`;
  const res = await fetch(url, {
    headers: { authorization: `Bearer ${accessToken}` },
  });
  if (!res.ok) {
    throw new Error(`Firestore list failed (${res.status}) at ${collectionPath}`);
  }
  const json = (await res.json()) as {
    documents?: Array<{ fields?: Record<string, FirestoreValue> }>;
  };
  return (json.documents ?? []).map((doc) => {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(doc.fields ?? {})) {
      out[k] = fromFirestoreValue(v);
    }
    return out as T;
  });
}
