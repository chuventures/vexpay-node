type ErrorDetails = { status?: number; code?: string; docUrl?: string; body?: unknown; requestId?: string };

/** Every error the SDK throws extends VexPayError. */
export class VexPayError extends Error {
  /** HTTP status, when the API answered. */
  readonly status?: number;
  /**
   * Stable API code: the body's `code` (e.g. `insufficient_balance`, `validation_failed`, or an
   * uppercase risk or bank code such as `CARD_VELOCITY_BLOCKED`), else a lowercase `error`.
   */
  readonly code?: string;
  /** Docs page for `code`, e.g. `https://docs.vexpay.app/errors#insufficient_balance`, when the API sent one. */
  readonly docUrl?: string;
  /** Parsed response body, when the API answered. */
  readonly body?: unknown;
  /** Request id from the `x-request-id` response header, when present. */
  readonly requestId?: string;

  constructor(message: string, details: ErrorDetails = {}) {
    super(message);
    this.name = new.target.name;
    this.status = details.status;
    this.code = details.code;
    this.docUrl = details.docUrl;
    this.body = details.body;
    this.requestId = details.requestId;
  }
}

/** Invalid client configuration (e.g. missing API key). Thrown before any request. */
export class VexPayConfigurationError extends VexPayError {}

/** 401 — missing, invalid, or revoked API key. */
export class VexPayAuthenticationError extends VexPayError {}

/** 400, 403, 410, 422 and other non-retryable 4xx — fix the request before retrying. */
export class VexPayInvalidRequestError extends VexPayError {}

/** 404 — the resource does not exist (or belongs to another account). */
export class VexPayNotFoundError extends VexPayError {}

/** 409 — e.g. `external_ref_conflict`, `idempotency_key_reused`. */
export class VexPayConflictError extends VexPayError {}

/**
 * 429. When `isRateLimit` is true (VEX Pay's rate limiter), it was retried after `Retry-After`
 * before surfacing. Otherwise it is a risk decline (e.g. `CARD_VELOCITY_BLOCKED`) and was not retried.
 */
export class VexPayRateLimitError extends VexPayError {
  /** True when the API's rate limiter refused the request (body `rate_limited` or a `RateLimit` header). */
  readonly isRateLimit: boolean;
  /** Seconds to wait, from the `Retry-After` header, when present. */
  readonly retryAfterSeconds?: number;
  /** Raw `RateLimit` header, e.g. `"write";r=0;t=2`. */
  readonly rateLimit?: string;
  /** Raw `RateLimit-Policy` header, e.g. `"write";q=50;w=2`. */
  readonly rateLimitPolicy?: string;

  constructor(
    message: string,
    details: ErrorDetails & {
      isRateLimit?: boolean;
      retryAfterSeconds?: number;
      rateLimit?: string;
      rateLimitPolicy?: string;
    } = {},
  ) {
    super(message, details);
    this.isRateLimit = details.isRateLimit ?? false;
    this.retryAfterSeconds = details.retryAfterSeconds;
    this.rateLimit = details.rateLimit;
    this.rateLimitPolicy = details.rateLimitPolicy;
  }
}

/** 5xx — VEX Pay or an upstream bank failed. Retried automatically before surfacing. */
export class VexPayAPIError extends VexPayError {}

/** The request never got an HTTP answer (DNS, refused, reset). */
export class VexPayConnectionError extends VexPayError {}

/** The request exceeded `timeoutMs`. */
export class VexPayTimeoutError extends VexPayConnectionError {}

/** A webhook signature did not verify (see `webhooks.constructEvent`). */
export class VexPaySignatureVerificationError extends VexPayError {}

/** Legacy `error` values that are codes (not HTTP reason phrases such as `Bad Request`). */
const MACHINE_CODE = /^[a-z][a-z0-9_]*$/;
/** `code` is stable: lowercase snake_case, or an uppercase risk or bank code (`PAYER_BLOCKED`, `AM04`). */
const API_CODE = /^[A-Za-z0-9][A-Za-z0-9_]*$/;

/** The body's `code` first, then a machine-readable `error` (APIs before `code` existed). */
function codeFrom(body: unknown): string | undefined {
  if (!body || typeof body !== 'object') return undefined;
  const { code, error } = body as { code?: unknown; error?: unknown };
  if (typeof code === 'string' && API_CODE.test(code)) return code;
  if (typeof error === 'string' && MACHINE_CODE.test(error)) return error;
  return undefined;
}

function docUrlFrom(body: unknown): string | undefined {
  const docUrl = body && typeof body === 'object' ? (body as { docUrl?: unknown }).docUrl : undefined;
  return typeof docUrl === 'string' && docUrl ? docUrl : undefined;
}

function messageFrom(body: unknown, status: number): string {
  if (body && typeof body === 'object') {
    const { message, error } = body as { message?: unknown; error?: unknown };
    if (Array.isArray(message)) return message.join('; ');
    if (typeof message === 'string' && message) return message;
    if (typeof error === 'string' && error) return error;
  }
  if (typeof body === 'string' && body) return body;
  return `VEX Pay API responded with HTTP ${status}`;
}

/** Maps an HTTP error response to the matching error class. */
export function errorFromResponse(
  status: number,
  body: unknown,
  requestId?: string,
  headers?: { get(name: string): string | null },
): VexPayError {
  const code = codeFrom(body);
  const details = { status, code, docUrl: docUrlFrom(body), body, requestId };
  const message = messageFrom(body, status);

  if (status === 401) return new VexPayAuthenticationError(message, details);
  if (status === 404) return new VexPayNotFoundError(message, details);
  if (status === 409) return new VexPayConflictError(message, details);
  if (status === 429) {
    const rateLimit = headers?.get('ratelimit') ?? undefined;
    const retryAfter = Number(headers?.get('retry-after') ?? NaN);
    return new VexPayRateLimitError(message, {
      ...details,
      isRateLimit:
        Boolean(rateLimit) || code === 'rate_limited' || (body as { error?: unknown } | null)?.error === 'rate_limited',
      retryAfterSeconds: Number.isFinite(retryAfter) && retryAfter >= 0 ? retryAfter : undefined,
      rateLimit,
      rateLimitPolicy: headers?.get('ratelimit-policy') ?? undefined,
    });
  }
  if (status >= 500) return new VexPayAPIError(message, details);
  return new VexPayInvalidRequestError(message, details);
}
