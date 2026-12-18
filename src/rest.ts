import { DiscordAPIError, RateLimitError } from './errors.js';
import { ClientIdentity } from './identity.js';
import type {
  APIActionJoinRequestBody,
  APIJoinRequest,
  APIJoinRequestList,
  APIMemberVerification,
  DiscordApiVersion,
} from './types.js';
import type { JoinRequestStatus } from './constants.js';

export interface RestOptions {
  /** User token. Can also be set later with {@link DiscordRestClient.setToken}. */
  token?: string;
  /** REST API version (default: 9). */
  apiVersion?: DiscordApiVersion;
  /** Retries for 429 and 5xx responses before throwing (default: 3). */
  retries?: number;
  /**
   * Client description for the `User-Agent` and `X-Super-Properties` headers.
   * Pass the client's identity so REST and the Gateway describe the same client.
   */
  identity?: ClientIdentity;
}

export interface RequestOptions {
  body?: unknown;
  query?: Record<string, string | number | undefined>;
}

export interface JoinRequestListQuery {
  status?: JoinRequestStatus;
  /** 1–100, Discord's default is 100. */
  limit?: number;
  before?: string;
  after?: string;
}

/**
 * Low-level REST client. It returns Discord's raw snake_case data; use
 * `client.joinRequests` for camelCase structures with methods.
 *
 * @example
 * ```ts
 * const rest = new DiscordRestClient({ token: process.env.DISCORD_TOKEN });
 * const { guild_join_requests } = await rest.getJoinRequests(guildId, { status: 'SUBMITTED' });
 * // Any other endpoint:
 * const me = await rest.request('GET', '/users/@me');
 * ```
 */
export class DiscordRestClient {
  readonly baseUrl: string;
  readonly identity: ClientIdentity;
  private readonly retries: number;
  private token: string | null;

  constructor(options: RestOptions = {}) {
    this.baseUrl = `https://discord.com/api/v${options.apiVersion ?? 9}`;
    this.retries = options.retries ?? 3;
    this.token = options.token ?? null;
    this.identity = options.identity ?? new ClientIdentity();
  }

  setToken(token: string): this {
    this.token = token;
    return this;
  }

  /**
   * Sends a request and parses the JSON response. Waits and retries on 429
   * (using Discord's `retry_after`) and on 5xx, up to `retries` times.
   *
   * @throws {RateLimitError} when still rate limited after the retries.
   * @throws {DiscordAPIError} for any other non-2xx response.
   */
  async request<T>(
    method: string,
    path: string,
    { body, query }: RequestOptions = {},
  ): Promise<T> {
    if (this.token === null) {
      throw new Error(
        'No token set. Call client.login(token) or rest.setToken(token) first.',
      );
    }
    const search = new URLSearchParams(
      Object.entries(query ?? {}).flatMap(([key, value]) =>
        value === undefined ? [] : [[key, String(value)] as [string, string]],
      ),
    ).toString();
    const url = `${this.baseUrl}${path}${search ? `?${search}` : ''}`;
    const { userAgent, superProperties } = await this.identity.get();
    const headers = {
      Authorization: this.token,
      'Content-Type': 'application/json',
      'User-Agent': userAgent,
      'X-Super-Properties': superProperties,
    };

    for (let attempt = 0; ; attempt++) {
      const response = await fetch(url, {
        method,
        headers,
        body: body === undefined ? undefined : JSON.stringify(body),
      });
      if (response.status === 204) return undefined as T;

      const text = await response.text();
      const parsed = parseJson(text);
      if (response.ok) return parsed as T;

      const canRetry = attempt < this.retries;
      if (response.status === 429) {
        const { retryAfter, global } = readRateLimit(response, parsed);
        if (!canRetry) {
          throw new RateLimitError(method, path, parsed, retryAfter, global);
        }
        await sleep(retryAfter * 1000);
        continue;
      }
      if (response.status >= 500 && canRetry) {
        await sleep(1000 * 2 ** attempt);
        continue;
      }
      throw new DiscordAPIError(
        response.status,
        readErrorCode(parsed),
        method,
        path,
        parsed,
      );
    }
  }

  getMemberVerification(guildId: string) {
    return this.request<APIMemberVerification>(
      'GET',
      `/guilds/${guildId}/member-verification`,
    );
  }

  getJoinRequests(guildId: string, query: JoinRequestListQuery = {}) {
    return this.request<APIJoinRequestList>(
      'GET',
      `/guilds/${guildId}/requests`,
      { query: { ...query } },
    );
  }

  actionJoinRequest(
    guildId: string,
    userId: string,
    body: APIActionJoinRequestBody,
  ) {
    return this.request<APIJoinRequest>(
      'PATCH',
      `/guilds/${guildId}/requests/${userId}`,
      { body },
    );
  }
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

const parseJson = (text: string): unknown => {
  if (!text) return undefined;
  try {
    return JSON.parse(text);
  } catch {
    return text;
  }
};

const readErrorCode = (body: unknown) =>
  body !== null &&
  typeof body === 'object' &&
  'code' in body &&
  typeof body.code === 'number'
    ? body.code
    : undefined;

const readRateLimit = (response: Response, body: unknown) => {
  const fromBody =
    body !== null && typeof body === 'object'
      ? (body as { retry_after?: number; global?: boolean })
      : {};
  const header = response.headers.get('retry-after');
  return {
    retryAfter: fromBody.retry_after ?? (header === null ? 1 : Number(header)),
    global: fromBody.global ?? false,
  };
};
