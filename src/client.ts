import { EventEmitter } from 'node:events';
import type { GatewayError } from './errors.js';
import { DiscordGateway, type GatewayReadyData } from './gateway.js';
import { ClientIdentity, type ClientProperties } from './identity.js';
import { JoinRequestManager } from './managers/JoinRequestManager.js';
import { DiscordRestClient } from './rest.js';
import { JoinRequest } from './structures/JoinRequest.js';
import { User } from './structures/User.js';
import type {
  DiscordApiVersion,
  GatewayJoinRequestDeletePayload,
  GatewayJoinRequestPayload,
} from './types.js';

export interface ClientOptions {
  /**
   * Servers to subscribe to. The client subscribes after every (re)connect,
   * so join-request events keep arriving after a dropped connection.
   */
  guilds?: string[];
  /**
   * REST API version used for `https://discord.com/api/v{n}` (default: 9).
   * v10 is untested with user tokens; opt in at your own risk.
   */
  apiVersion?: DiscordApiVersion;
  /**
   * Gateway version used for `wss://gateway.discord.gg/?v={n}` (default: 9).
   * Set independently of `apiVersion` so a failure can be isolated to REST or Gateway.
   */
  gatewayVersion?: DiscordApiVersion;
  /** Retries for REST 429 and 5xx responses (default: 3). */
  restRetries?: number;
  /**
   * Client description merged over the defaults, sent as the IDENTIFY `properties`
   * and the REST `X-Super-Properties` header; `browser_user_agent` is also the
   * `User-Agent`. When another client uses the same token, pass the values it sends.
   */
  properties?: Partial<ClientProperties>;
  /**
   * Look up the current Discord build number and Chrome version before the first
   * request, refreshed every 30 minutes (default: true). Fields set in
   * `properties` are not looked up. On failure the bundled values are used.
   */
  lookupClientInfo?: boolean;
}

/** Identifies a join request that was withdrawn or removed. */
export interface DeletedJoinRequest {
  id: string;
  guildId: string;
  userId: string;
}

export interface ClientEvents {
  /** Connected and identified. Fires once per `login()`, not on resume. */
  ready: [client: JoinRequestsClient];
  /** A user submitted a join request. */
  joinRequestCreate: [request: JoinRequest];
  /** A join request changed, e.g. it was approved, rejected or resubmitted. */
  joinRequestUpdate: [request: JoinRequest];
  joinRequestDelete: [request: DeletedJoinRequest];
  /** Every Gateway dispatch, unparsed. */
  raw: [event: string, data: unknown];
  /** The Gateway connection closed. `willReconnect` is false after a fatal close code. */
  disconnect: [code: number, reason: string, willReconnect: boolean];
  /** The connection came back and missed events were replayed. */
  resumed: [];
  debug: [message: string];
  error: [error: Error];
}

/**
 * Watches and manages a server's join requests with a user account.
 *
 * @example
 * ```ts
 * const client = new JoinRequestsClient({ guilds: ['GUILD_ID'] });
 *
 * client.on('joinRequestCreate', async (request) => {
 *   console.log(`${request.user?.displayName} applied`);
 *   await request.approve();
 * });
 *
 * await client.login(process.env.DISCORD_TOKEN);
 * ```
 */
export class JoinRequestsClient extends EventEmitter<ClientEvents> {
  readonly rest: DiscordRestClient;
  /** The client description shared by REST and the Gateway. */
  readonly identity: ClientIdentity;
  readonly joinRequests: JoinRequestManager;
  /** The logged-in account. `null` until `ready`. */
  user: User | null = null;
  readyAt: Date | null = null;
  private readonly gateway: DiscordGateway;
  private readonly subscriptions = new Map<string, string | undefined>();

  constructor(options: ClientOptions = {}) {
    // A rejected async listener (e.g. a failed `await request.approve()`) becomes an 'error' event.
    super({ captureRejections: true });
    this.identity = new ClientIdentity({
      properties: options.properties,
      lookup: options.lookupClientInfo,
    });
    this.identity.on('debug', (message) => this.emit('debug', message));
    this.rest = new DiscordRestClient({
      apiVersion: options.apiVersion,
      retries: options.restRetries,
      identity: this.identity,
    });
    this.gateway = new DiscordGateway({
      gatewayVersion: options.gatewayVersion,
      identity: this.identity,
    });
    this.joinRequests = new JoinRequestManager(this);
    for (const guildId of options.guilds ?? []) {
      this.subscriptions.set(guildId, undefined);
    }

    this.gateway.on('ready', (data) => this.handleReady(data));
    this.gateway.on('resumed', () => {
      this.resubscribe();
      this.emit('resumed');
    });
    this.gateway.on('dispatch', (event, data) =>
      this.handleDispatch(event, data),
    );
    this.gateway.on('close', (code, reason, willReconnect) =>
      this.emit('disconnect', code, reason, willReconnect),
    );
    this.gateway.on('fatal', (error) => this.handleFatal(error));
    this.gateway.on('debug', (message) => this.emit('debug', message));
    this.gateway.on('error', (error) => this.emit('error', error));
  }

  isReady() {
    return this.readyAt !== null;
  }

  /**
   * Sets the token for REST and connects to the Gateway.
   * Resolves with the token once `ready` fires.
   *
   * @param token User token (not a bot token). Defaults to `process.env.DISCORD_TOKEN`.
   * @throws when no token is given, or with a {@link GatewayError} when
   * Discord refuses the connection (e.g. close code 4004 for an invalid token).
   */
  async login(token = process.env.DISCORD_TOKEN) {
    if (!token) {
      throw new Error(
        'No token provided. Pass it to login() or set DISCORD_TOKEN.',
      );
    }
    this.rest.setToken(token);
    const ready = new Promise<void>((resolve, reject) => {
      const onReady = () => {
        this.gateway.off('fatal', onFatal);
        resolve();
      };
      const onFatal = (error: GatewayError) => {
        this.off('ready', onReady);
        reject(error);
      };
      this.once('ready', onReady);
      this.gateway.once('fatal', onFatal);
    });
    this.gateway.connect(token);
    await ready;
    return token;
  }

  /** Closes the Gateway connection. REST calls keep working. */
  destroy(): void {
    this.gateway.destroy();
    this.readyAt = null;
  }

  /**
   * Subscribes to a server's events, now if connected and again after every reconnect.
   * Servers in the `guilds` option are subscribed automatically.
   *
   * @param channelId A text channel in the server. Some servers only send
   * events after the client has "opened" a channel there.
   */
  subscribe(guildId: string, channelId?: string): void {
    this.subscriptions.set(guildId, channelId);
    if (this.isReady()) this.gateway.subscribeGuild(guildId, channelId);
  }

  private handleReady(data: GatewayReadyData): void {
    this.resubscribe();
    // READY also follows a reconnect that could not resume; `ready` fires only the first time.
    if (this.readyAt !== null) return;
    this.user = new User(data.user);
    this.readyAt = new Date();
    this.emit('ready', this);
  }

  private handleFatal(error: GatewayError): void {
    const wasReady = this.isReady();
    this.readyAt = null;
    // Before ready, login() rejects with this error instead.
    if (wasReady) this.emit('error', error);
  }

  private resubscribe(): void {
    for (const [guildId, channelId] of this.subscriptions) {
      this.gateway.subscribeGuild(guildId, channelId);
    }
  }

  /**
   * Feeds a Gateway dispatch from a connection you already have, so join-request
   * events work without opening a second session with `login()`. Emits `raw`
   * and, for GUILD_JOIN_REQUEST_*, the matching `joinRequest*` event.
   *
   * @example
   * ```ts
   * const client = new JoinRequestsClient();
   * client.rest.setToken(token); // REST only, no second Gateway session
   * selfbot.on('raw', (packet) => client.handleDispatch(packet.t, packet.d));
   * ```
   */
  handleDispatch(event: string, data: unknown): void {
    this.emit('raw', event, data);
    switch (event) {
      case 'GUILD_JOIN_REQUEST_CREATE':
      case 'GUILD_JOIN_REQUEST_UPDATE': {
        const request = this.parseJoinRequest(
          event,
          data as GatewayJoinRequestPayload,
        );
        if (!request) return;
        this.emit(
          event === 'GUILD_JOIN_REQUEST_CREATE'
            ? 'joinRequestCreate'
            : 'joinRequestUpdate',
          request,
        );
        break;
      }
      case 'GUILD_JOIN_REQUEST_DELETE': {
        const payload = data as GatewayJoinRequestDeletePayload;
        this.emit('joinRequestDelete', {
          id: payload.id,
          guildId: payload.guild_id,
          userId: payload.user_id,
        });
        break;
      }
    }
  }

  private parseJoinRequest(event: string, payload: GatewayJoinRequestPayload) {
    try {
      return new JoinRequest(this, payload.request, payload.status);
    } catch (error) {
      // A malformed payload must not throw out of the socket's message handler.
      this.emit(
        'error',
        new Error(`Failed to parse ${event}`, { cause: error }),
      );
      return null;
    }
  }
}
