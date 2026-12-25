import type { ContentfulStatusCode } from 'hono/utils/http-status';
import type { z } from 'zod';

export class ApiError extends Error {
  constructor(
    public status: ContentfulStatusCode,
    public code: string,
    message: string,
    public details?: unknown,
  ) {
    super(message);
  }
}

export const errorBody = (code: string, message: string, details?: unknown) => ({ error: { code, message, ...(details ? { details } : {}) } });

/** Validates a body with a Zod schema; 400 with per-field messages the app can show under each input. */
export function parse<S extends z.ZodType>(schema: S, body: unknown): z.infer<S> {
  const r = schema.safeParse(body);
  if (r.success) return r.data;
  const fields: Record<string, string> = {};
  for (const issue of r.error.issues) {
    const key = issue.path.join('.') || '_';
    fields[key] ??= issue.message;
  }
  throw new ApiError(400, 'invalid', 'Some fields need fixing.', { fields });
}

/**
 * A warning the person may go past ("warn, never block"): the first call fails with this code and `canContinue`;
 * the app shows the message and, if they still want it, sends the same request with `ok: [code]`.
 */
export function warnUnless(body: unknown, code: string, message: string, more: object = {}) {
  const ok = body && typeof body === 'object' ? (body as { ok?: unknown }).ok : undefined;
  if (Array.isArray(ok) && ok.includes(code)) return;
  throw new ApiError(409, code, message, { canContinue: true, ...more });
}

export const notFound = (what: string) => new ApiError(404, 'not_found', `${what} not found.`);

/**
 * For PATCH: validates, then keeps only the keys the client actually sent. (Zod 4 still fills
 * `.default()` values inside `.partial()`, which would silently reset untouched fields.)
 */
export function parsePatch<S extends z.ZodType>(schema: S, body: unknown): Partial<z.infer<S>> {
  const data = parse(schema, body) as Record<string, unknown>;
  const sent = body && typeof body === 'object' ? new Set(Object.keys(body)) : new Set<string>();
  return Object.fromEntries(Object.entries(data).filter(([k]) => sent.has(k))) as Partial<z.infer<S>>;
}
