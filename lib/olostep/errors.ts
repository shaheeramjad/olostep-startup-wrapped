import { MAX_ERROR_MESSAGE_LENGTH } from './defaults';

/**
 * One error class for every Olostep failure, with a typed subclass per kind.
 * Callers switch on `kind` (exhaustively) instead of matching message strings.
 */
export type OlostepErrorKind = 'auth' | 'credits' | 'rate_limit' | 'temporary' | 'permanent' | 'network';

export abstract class OlostepError extends Error {
  abstract readonly kind: OlostepErrorKind;
  constructor(
    message: string,
    /** HTTP status, when the API answered. */
    readonly status?: number,
    /** The API's error code (e.g. `access_restricted`), when it sent one. */
    readonly code?: string,
  ) {
    super(message);
    this.name = new.target.name;
  }
}

/** Missing or rejected API key (HTTP 401). */
export class OlostepAuthError extends OlostepError {
  readonly kind = 'auth' as const;
}
/** Out of credits (HTTP 402). */
export class OlostepCreditsError extends OlostepError {
  readonly kind = 'credits' as const;
}
/** Still rate limited after the retries (HTTP 429). */
export class OlostepRateLimitError extends OlostepError {
  readonly kind = 'rate_limit' as const;
}
/** Gateway errors still failing after the retries (HTTP 502, 503, 504). */
export class OlostepTemporaryError extends OlostepError {
  readonly kind = 'temporary' as const;
}
/** Any other non-2xx status, or a response we could not understand. Never retried. */
export class OlostepPermanentError extends OlostepError {
  readonly kind = 'permanent' as const;
}
/** No answer at all: DNS, connection reset, timeout, or the request was aborted. */
export class OlostepNetworkError extends OlostepError {
  readonly kind = 'network' as const;
}

export const MISSING_KEY_MESSAGE = 'Olostep API key is missing. Set OLOSTEP_API_KEY or pass apiKey.';

function detailOf(body: unknown): string | undefined {
  if (typeof body === 'string') return body.trim() || undefined;
  if (body && typeof body === 'object') {
    const record = body as Record<string, unknown>;
    for (const key of ['detail', 'message', 'title'] as const) {
      const value = record[key];
      if (typeof value === 'string' && value.trim()) return value.trim();
    }
  }
  return undefined;
}

function codeOf(body: unknown): string | undefined {
  if (body && typeof body === 'object') {
    const code = (body as Record<string, unknown>).code;
    if (typeof code === 'string') return code;
  }
  return undefined;
}

/** The exact house message for an HTTP status. */
export function messageForStatus(status: number, body: unknown): string {
  switch (status) {
    case 401:
      return 'Olostep rejected the API key (HTTP 401). Check OLOSTEP_API_KEY.';
    case 402:
      return 'The Olostep account is out of credits (HTTP 402).';
    case 429:
      return 'Olostep rate limit reached (HTTP 429).';
    default: {
      const detail = detailOf(body);
      const message = detail ? `HTTP ${status}: ${detail}` : `HTTP ${status}`;
      return message.slice(0, MAX_ERROR_MESSAGE_LENGTH);
    }
  }
}

/** Maps a final (non-retried) HTTP failure to its typed error. */
export function errorForStatus(status: number, body: unknown): OlostepError {
  const message = messageForStatus(status, body);
  const code = codeOf(body);
  if (status === 401) return new OlostepAuthError(message, status, code);
  if (status === 402) return new OlostepCreditsError(message, status, code);
  if (status === 429) return new OlostepRateLimitError(message, status, code);
  if (status === 502 || status === 503 || status === 504)
    return new OlostepTemporaryError(message, status, code);
  return new OlostepPermanentError(message, status, code);
}
