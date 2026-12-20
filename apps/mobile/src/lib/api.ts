/** Thin fetch wrapper for the Worker API: auth token, current property, timeouts and readable errors. */
export const API_BASE = (process.env.EXPO_PUBLIC_API_BASE_URL || 'https://atithiflow-api.anvaddya-api.workers.dev').replace(/\/$/, '');

export class ApiFail extends Error {
  constructor(
    public status: number,
    public code: string,
    message: string,
    public fields: Record<string, string> = {},
    public details?: Record<string, unknown>,
  ) {
    super(message);
  }
}

let getToken: () => Promise<string | null> = async () => null;
let getOrg: () => string | null = () => null;

export function configureApi(o: { getToken: () => Promise<string | null>; getOrg: () => string | null }) {
  getToken = o.getToken;
  getOrg = o.getOrg;
}
export const currentOrg = () => getOrg();

/** Shared phone: who is using it right now ("staffId:pin"), sent with every request. Cleared on sign-out. */
let staffPin: { id: string; name: string; pin: string } | null = null;
export const setStaffPin = (p: { id: string; name: string; pin: string } | null) => {
  staffPin = p;
};
export const currentStaff = () => staffPin;

async function request<T>(method: string, path: string, body?: unknown): Promise<T> {
  const token = await getToken();
  const headers: Record<string, string> = { accept: 'application/json' };
  if (body !== undefined) headers['content-type'] = 'application/json';
  if (token) headers.authorization = `Bearer ${token}`;
  const org = getOrg();
  if (org) headers['x-org-id'] = org;
  if (staffPin) headers['x-staff-pin'] = `${staffPin.id}:${staffPin.pin}`;
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), 15_000);
  let res: Response;
  try {
    res = await fetch(`${API_BASE}${path}`, { method, headers, body: body === undefined ? undefined : JSON.stringify(body), signal: ctrl.signal });
  } catch {
    throw new ApiFail(0, 'offline', 'No internet connection. Please try again.');
  } finally {
    clearTimeout(timer);
  }
  const json = (await res.json().catch(() => ({}))) as { error?: { code: string; message: string; details?: { fields?: Record<string, string> } & Record<string, unknown> } };
  if (!res.ok) {
    const e = json.error;
    throw new ApiFail(res.status, e?.code ?? 'error', e?.message ?? 'Something went wrong.', e?.details?.fields ?? {}, e?.details);
  }
  return json as T;
}

export const api = {
  get: <T>(p: string) => request<T>('GET', p),
  post: <T>(p: string, b: unknown = {}) => request<T>('POST', p, b),
  patch: <T>(p: string, b: unknown) => request<T>('PATCH', p, b),
  put: <T>(p: string, b: unknown) => request<T>('PUT', p, b),
  del: <T>(p: string) => request<T>('DELETE', p),
};
