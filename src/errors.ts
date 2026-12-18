import { DiscordErrorCode } from './constants.js';

/**
 * Thrown when Discord answers a REST request with a non-2xx status.
 *
 * @example
 * ```ts
 * try {
 *   await client.joinRequests.fetch(guildId);
 * } catch (error) {
 *   if (error instanceof DiscordAPIError && error.status === 403) {
 *     console.error('This account needs KICK_MEMBERS in the server.');
 *   }
 * }
 * ```
 */
export class DiscordAPIError extends Error {
  override name = 'DiscordAPIError';

  constructor(
    readonly status: number,
    /** Discord's JSON error code (e.g. 10068), when the body has one. */
    readonly code: number | undefined,
    readonly method: string,
    readonly path: string,
    /** The response body, parsed as JSON when possible. */
    readonly body: unknown,
  ) {
    super(describeFailure(status, code, method, path, body));
  }
}

/** A {@link DiscordAPIError} for HTTP 429 that was not retried, or ran out of retries. */
export class RateLimitError extends DiscordAPIError {
  override name = 'RateLimitError';

  constructor(
    method: string,
    path: string,
    body: unknown,
    /** Seconds Discord asked to wait. */
    readonly retryAfter: number,
    readonly global: boolean,
  ) {
    super(429, undefined, method, path, body);
  }
}

/**
 * Emitted (or rejected from `login()`) when the Gateway closes with a code
 * that reconnecting cannot fix, such as 4004 for an invalid token.
 */
export class GatewayError extends Error {
  override name = 'GatewayError';

  constructor(
    readonly closeCode: number,
    reason: string,
  ) {
    super(
      `Gateway closed with ${closeCode}${reason ? ` (${reason})` : ''}: ${GATEWAY_CLOSE_HINTS[closeCode] ?? 'not reconnecting.'}`,
    );
  }
}

const GATEWAY_CLOSE_HINTS: Record<number, string> = {
  4004: 'the token is invalid.',
  4010: 'invalid shard.',
  4011: 'sharding required.',
  4012: 'invalid API version.',
  4013: 'invalid intents.',
  4014: 'disallowed intents.',
};

const describeFailure = (
  status: number,
  code: number | undefined,
  method: string,
  path: string,
  body: unknown,
) => {
  const discordMessage =
    body !== null && typeof body === 'object' && 'message' in body
      ? String(body.message)
      : typeof body === 'string' && body
        ? body
        : 'no message';
  const hint =
    code === DiscordErrorCode.UnknownGuildMemberVerificationForm
      ? ' Join requests are not enabled on this server.'
      : status === 401
        ? ' The token is invalid or missing.'
        : status === 403
          ? ' Join-request endpoints need the KICK_MEMBERS permission in the server.'
          : '';
  return `${method} ${path} failed with ${status}${code !== undefined ? ` (code ${code})` : ''}: ${discordMessage}.${hint}`;
};
