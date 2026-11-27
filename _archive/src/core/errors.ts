/**
 * HTTP-aware errors. Throw these anywhere below a route handler; the dispatcher turns them into
 * `{ error: { code, message, requestId, fields?, details? } }` with the given status.
 * Anything that is not an HttpError becomes a 500 with a request id and no stack trace.
 */

/** Field path → message, e.g. `{ 'email': 'Invalid email', 'items.0.name': 'Required' }`. */
export type FieldErrors = Record<string, string>;

export class HttpError extends Error {
  readonly status: number;
  /** Stable machine-readable code, snake_case: 'not_found', 'validation_failed', 'step_up_required'. */
  readonly code: string;
  readonly fields?: FieldErrors;
  /** Extra JSON-safe detail for the client (never secrets, never stack traces). */
  readonly details?: unknown;
  /** Extra response headers, e.g. `Retry-After` for 429. */
  readonly headers?: Record<string, string>;

  constructor(
    status: number,
    code: string,
    message: string,
    extra: { fields?: FieldErrors; details?: unknown; headers?: Record<string, string> } = {},
  ) {
    super(message);
    this.name = 'HttpError';
    this.status = status;
    this.code = code;
    if (extra.fields) this.fields = extra.fields;
    if (extra.details !== undefined) this.details = extra.details;
    if (extra.headers) this.headers = extra.headers;
  }
}

export function isHttpError(err: unknown): err is HttpError {
  return err instanceof HttpError;
}

/** 400 — the request is malformed or breaks a rule the client can fix. */
export function badRequest(code: string, message: string, fields?: FieldErrors): HttpError {
  return new HttpError(400, code, message, fields ? { fields } : {});
}

/** 400 validation_failed with per-field messages. */
export function validationFailed(fields: FieldErrors, message = 'Some fields need attention.'): HttpError {
  return new HttpError(400, 'validation_failed', message, { fields });
}

/** 401 — no (valid) session, link session or employee session. */
export function unauthorized(message = 'Sign in to continue.', code = 'unauthorized'): HttpError {
  return new HttpError(401, code, message);
}

/** 403 — signed in, can see the organisation, but the role does not allow this action. */
export function forbidden(message = 'Your role does not allow this action.', code = 'forbidden'): HttpError {
  return new HttpError(403, code, message);
}

/**
 * 404 — also used for records and organisations the caller may not see (tenant isolation:
 * another organisation's record answers 404, never 403).
 */
export function notFound(what = 'Record', code = 'not_found'): HttpError {
  return new HttpError(404, code, `${what} not found.`);
}

/** 409 — the request conflicts with the current state (duplicate, wrong status for this step). */
export function conflict(code: string, message: string, details?: unknown): HttpError {
  return new HttpError(409, code, message, details === undefined ? {} : { details });
}

/** 402 — a paid allowance (the organisation's monthly AI budget) is used up. */
export function paymentRequired(code: string, message: string, details?: unknown): HttpError {
  return new HttpError(402, code, message, details === undefined ? {} : { details });
}

/** 429 — rate limit hit. */
export function tooManyRequests(retryAfterSec: number, message = 'Too many attempts. Try again later.'): HttpError {
  const seconds = Math.max(1, Math.ceil(retryAfterSec));
  return new HttpError(429, 'rate_limited', message, {
    headers: { 'Retry-After': String(seconds) },
    details: { retryAfterSec: seconds },
  });
}

/** Throws 404 when the value is null/undefined; returns it otherwise. Handy after scoped lookups. */
export function found<T>(value: T | null | undefined, what = 'Record'): T {
  if (value === null || value === undefined) throw notFound(what);
  return value;
}

/** Throws a 500-class programming error with a clear message (e.g. a missing org in a context). */
export function invariant(condition: unknown, message: string): asserts condition {
  if (!condition) throw new Error(`Invariant failed: ${message}`);
}
