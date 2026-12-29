/** Thin fetch wrapper for the Worker API: auth token, current property, timeouts and readable errors. */
export const API_BASE = (process.env.EXPO_PUBLIC_API_BASE_URL || (process.env.EXPO_PUBLIC_DEMO === '1' ? 'https://demo.invalid' : 'https://atithiflow-api.anvaddya-api.workers.dev')).replace(/\/$/, '');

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

let getToken: (fresh?: boolean) => Promise<string | null> = async () => null;
let getOrg: () => string | null = () => null;
let onAccessLost: () => void = () => undefined;
/** Shows a warning and answers whether the person wants to go on. Set by ConfirmHost. */
let askFirst: (message: string, code: string) => Promise<boolean> = async () => false;
export const setAskFirst = (fn: typeof askFirst) => {
  askFirst = fn;
};
/** The person read a warning and chose to stop: nothing went wrong, so nothing is shown. */
export const STOPPED = 'stopped';

export function configureApi(o: { getToken: (fresh?: boolean) => Promise<string | null>; getOrg: () => string | null; onAccessLost?: () => void }) {
  getToken = o.getToken;
  getOrg = o.getOrg;
  onAccessLost = o.onAccessLost ?? onAccessLost;
}
export const currentOrg = () => getOrg();

/** Shared phone: who is using it right now ("staffId:pin"), sent with every request. Cleared on sign-out. */
let staffPin: { id: string; name: string; pin: string } | null = null;
export const setStaffPin = (p: { id: string; name: string; pin: string } | null) => {
  staffPin = p;
};
export const currentStaff = () => staffPin;

async function request<T>(method: string, path: string, body?: unknown, retried = false): Promise<T> {
  // Offline, refreshing an expired login token fails first: that is a connection problem, not a login problem.
  const token = await getToken(retried).catch(() => {
    throw new ApiFail(0, 'offline', 'No internet connection. Please try again.');
  });
  const headers: Record<string, string> = { accept: 'application/json' };
  if (body !== undefined) headers['content-type'] = 'application/json';
  if (token) headers.authorization = `Bearer ${token}`;
  const org = getOrg();
  if (org) headers['x-org-id'] = org;
  if (staffPin) headers['x-staff-pin'] = `${staffPin.id}:${staffPin.pin}`;
  const ctrl = new AbortController();
  let slow = false;
  const timer = setTimeout(() => {
    slow = true;
    ctrl.abort();
  }, 20_000);
  let res: Response;
  try {
    res = await fetch(`${API_BASE}${path}`, { method, headers, body: body === undefined ? undefined : JSON.stringify(body), signal: ctrl.signal });
  } catch {
    // A save that timed out may still have reached the server, so say so instead of inviting a second tap.
    if (slow) throw new ApiFail(0, 'timeout', method === 'GET' ? 'The internet is very slow right now. Please try again.' : 'The internet is very slow. Check the page first: this may already be saved.');
    throw new ApiFail(0, 'offline', 'No internet connection. Please try again.');
  } finally {
    clearTimeout(timer);
  }
  const json = (await res.json().catch(() => ({}))) as { error?: { code: string; message: string; details?: { fields?: Record<string, string> } & Record<string, unknown> } };
  if (!res.ok) {
    const e = json.error;
    // The login token ran out while the app was open: get a new one and try once more.
    if (res.status === 401 && token && !retried) return request<T>(method, path, body, true);
    // Removed from the property, or the shared-phone PIN changed: stop showing what is no longer theirs.
    if (e?.code === 'not_member') onAccessLost();
    if (e?.code === 'bad_pin' || e?.code === 'pin_locked') staffPin = null;
    // "Warn, never block": the server names what looks wrong; if the person still wants it, the same request goes again.
    if (res.status === 409 && e?.details?.canContinue) {
      if (!(await askFirst(e.message, e.code))) throw new ApiFail(409, STOPPED, e.message, {}, e.details);
      const b = (body ?? {}) as Record<string, unknown>;
      const ok = Array.isArray(b.ok) ? (b.ok as string[]) : [];
      if (!ok.includes(e.code)) return request<T>(method, path, { ...b, ok: [...ok, e.code] }, retried);
    }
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
