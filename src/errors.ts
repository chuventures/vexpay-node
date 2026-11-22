/** Every error the SDK throws extends VexPayError. */
export class VexPayError extends Error {
  /** HTTP status, when the API answered. */
  readonly status?: number;
  /** Machine-readable API code, e.g. `insufficient_balance`. */
  readonly code?: string;
  /** Parsed response body, when the API answered. */
  readonly body?: unknown;
  /** Request id from the `x-request-id` response header, when present. */
  readonly requestId?: string;

  constructor(
    message: string,
    details: { status?: number; code?: string; body?: unknown; requestId?: string } = {},
  ) {
    super(message);
    this.name = new.target.name;
    this.status = details.status;
    this.code = details.code;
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
    details: {
      status?: number;
      code?: string;
      body?: unknown;
      requestId?: string;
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

const MACHINE_CODE = /^[a-z][a-z0-9_]*$/;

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
  const rawCode = body && typeof body === 'object' ? (body as { error?: unknown }).error : undefined;
  const code = typeof rawCode === 'string' && MACHINE_CODE.test(rawCode) ? rawCode : undefined;
  const details = { status, code, body, requestId };
  const message = messageFrom(body, status);

  if (status === 401) return new VexPayAuthenticationError(message, details);
  if (status === 404) return new VexPayNotFoundError(message, details);
  if (status === 409) return new VexPayConflictError(message, details);
  if (status === 429) {
    const rateLimit = headers?.get('ratelimit') ?? undefined;
    const retryAfter = Number(headers?.get('retry-after') ?? NaN);
    return new VexPayRateLimitError(message, {
      ...details,
      isRateLimit: Boolean(rateLimit) || (body as { error?: unknown } | null)?.error === 'rate_limited',
      retryAfterSeconds: Number.isFinite(retryAfter) && retryAfter >= 0 ? retryAfter : undefined,
      rateLimit,
      rateLimitPolicy: headers?.get('ratelimit-policy') ?? undefined,
    });
  }
  if (status >= 500) return new VexPayAPIError(message, details);
  return new VexPayInvalidRequestError(message, details);
}
