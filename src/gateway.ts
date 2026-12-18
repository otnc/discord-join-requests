import { EventEmitter } from 'node:events';
import WebSocket from 'ws';
import { GatewayError } from './errors.js';
import { ClientIdentity, type ClientProperties } from './identity.js';
import type { APIUser, DiscordApiVersion } from './types.js';

const DEFAULT_GATEWAY_URL = 'wss://gateway.discord.gg';
const MAX_RECONNECT_DELAY_MS = 60_000;

const GatewayOpCode = {
  DISPATCH: 0,
  HEARTBEAT: 1,
  IDENTIFY: 2,
  RESUME: 6,
  RECONNECT: 7,
  INVALID_SESSION: 9,
  HELLO: 10,
  HEARTBEAT_ACK: 11,
  LAZY_REQUEST: 14,
} as const;

// Reconnecting after these would only repeat the failure (and look like abuse to Discord).
const FATAL_CLOSE_CODES = new Set([4004, 4010, 4011, 4012, 4013, 4014]);
// The session is gone: reconnect, but IDENTIFY instead of RESUME.
const SESSION_INVALIDATING_CLOSE_CODES = new Set([4007, 4009]);
// Any code other than 1000/1001 keeps the session resumable when we close it ourselves.
const RESUMABLE_CLOSE_CODE = 4000;

interface GatewayPayload {
  op: number;
  d: unknown;
  s?: number | null;
  t?: string | null;
}

export interface GatewayReadyData {
  session_id: string;
  resume_gateway_url: string;
  user: APIUser;
}

export interface GatewayOptions {
  /** Gateway version (default: 9). */
  gatewayVersion?: DiscordApiVersion;
  /** Client description for IDENTIFY and the handshake `User-Agent`. */
  identity?: ClientIdentity;
}

export interface GatewayEvents {
  dispatch: [event: string, data: unknown];
  ready: [data: GatewayReadyData];
  resumed: [];
  /** `willReconnect` is false after `destroy()` and after a fatal close code. */
  close: [code: number, reason: string, willReconnect: boolean];
  fatal: [error: GatewayError];
  debug: [message: string];
  error: [error: Error];
}

/**
 * User-account Gateway connection. It keeps the session alive with heartbeats,
 * resumes after drops instead of identifying again, backs off between
 * reconnects, and stops for good on close codes such as 4004 (invalid token).
 */
export class DiscordGateway extends EventEmitter<GatewayEvents> {
  private readonly query: string;
  private readonly identity: ClientIdentity;
  private properties: ClientProperties | null = null;
  private token: string | null = null;
  private ws: WebSocket | null = null;
  private heartbeatTimer: NodeJS.Timeout | null = null;
  private heartbeatInitialTimer: NodeJS.Timeout | null = null;
  private reconnectTimer: NodeJS.Timeout | null = null;
  private heartbeatAcked = true;
  private sequence: number | null = null;
  private sessionId: string | null = null;
  private resumeUrl: string | null = null;
  private reconnectAttempts = 0;
  private destroyed = true;

  constructor(options: GatewayOptions = {}) {
    super();
    this.query = `/?v=${options.gatewayVersion ?? 9}&encoding=json`;
    this.identity = options.identity ?? new ClientIdentity();
  }

  connect(token: string): void {
    if (!this.destroyed) return;
    this.token = token;
    this.destroyed = false;
    this.openSocket();
  }

  destroy(): void {
    this.destroyed = true;
    this.sessionId = null;
    this.sequence = null;
    this.resumeUrl = null;
    this.teardown(1000);
  }

  /**
   * Opcode 14 (Lazy Request). The official client sends it when a server is
   * opened; without it, server-scoped events such as join requests may not arrive.
   */
  subscribeGuild(guildId: string, channelId?: string): void {
    this.send({
      op: GatewayOpCode.LAZY_REQUEST,
      d: {
        guild_id: guildId,
        typing: true,
        activities: true,
        threads: true,
        ...(channelId ? { channels: { [channelId]: [[0, 99]] } } : {}),
      },
    });
  }

  private openSocket(): void {
    // The identity never rejects; it falls back to bundled values.
    void this.identity.get().then(({ properties, userAgent }) => {
      if (this.destroyed || this.ws) return;
      this.properties = properties;
      this.createSocket(userAgent);
    });
  }

  private createSocket(userAgent: string): void {
    const url = `${this.resumeUrl ?? DEFAULT_GATEWAY_URL}${this.query}`;
    this.emit('debug', `Connecting to ${url}`);
    const ws = new WebSocket(url, { headers: { 'User-Agent': userAgent } });
    this.ws = ws;

    ws.on('message', (data) => {
      const payload = parsePayload(data.toString());
      if (payload) this.handlePayload(payload);
    });
    ws.on('close', (code, reason) => this.handleClose(code, reason.toString()));
    ws.on('error', (error) => this.emit('error', error));
  }

  private handleClose(code: number, reason: string): void {
    this.teardown();
    if (this.destroyed) return;

    if (FATAL_CLOSE_CODES.has(code)) {
      this.destroyed = true;
      this.emit('close', code, reason, false);
      this.emit('fatal', new GatewayError(code, reason));
      return;
    }
    if (SESSION_INVALIDATING_CLOSE_CODES.has(code)) {
      this.sessionId = null;
      this.sequence = null;
    }
    this.emit('close', code, reason, true);
    this.scheduleReconnect();
  }

  private handlePayload(payload: GatewayPayload): void {
    if (payload.s !== null && payload.s !== undefined) {
      this.sequence = payload.s;
    }

    switch (payload.op) {
      case GatewayOpCode.HELLO: {
        const { heartbeat_interval } = payload.d as {
          heartbeat_interval: number;
        };
        this.startHeartbeat(heartbeat_interval);
        if (this.sessionId !== null && this.sequence !== null) {
          this.emit('debug', `Resuming session ${this.sessionId}`);
          this.send({
            op: GatewayOpCode.RESUME,
            d: {
              token: this.token,
              session_id: this.sessionId,
              seq: this.sequence,
            },
          });
        } else {
          this.identify();
        }
        break;
      }
      case GatewayOpCode.HEARTBEAT_ACK:
        this.heartbeatAcked = true;
        break;
      case GatewayOpCode.HEARTBEAT:
        this.sendHeartbeat();
        break;
      case GatewayOpCode.RECONNECT:
        this.emit('debug', 'Discord asked to reconnect');
        this.reconnectNow();
        break;
      case GatewayOpCode.INVALID_SESSION: {
        const resumable = payload.d === true;
        this.emit('debug', `Invalid session (resumable: ${resumable})`);
        if (!resumable) {
          this.sessionId = null;
          this.sequence = null;
        }
        this.teardown(RESUMABLE_CLOSE_CODE);
        // Discord asks clients to wait 1–5 s before identifying again.
        this.reconnectTimer = setTimeout(
          () => this.openSocket(),
          1000 + Math.random() * 4000,
        );
        break;
      }
      case GatewayOpCode.DISPATCH:
        this.handleDispatch(payload.t ?? '', payload.d);
        break;
    }
  }

  private handleDispatch(event: string, data: unknown): void {
    if (event === 'READY') {
      const ready = data as GatewayReadyData;
      this.sessionId = ready.session_id;
      this.resumeUrl = ready.resume_gateway_url;
      this.reconnectAttempts = 0;
      this.emit('ready', ready);
    } else if (event === 'RESUMED') {
      this.reconnectAttempts = 0;
      this.emit('resumed');
    }
    this.emit('dispatch', event, data);
  }

  private identify(): void {
    // A user-token IDENTIFY has no `intents` (bot-only); it mirrors the official client.
    // `properties` is the same object REST sends as X-Super-Properties.
    this.send({
      op: GatewayOpCode.IDENTIFY,
      d: {
        token: this.token,
        capabilities: 30717,
        properties: this.properties,
        presence: { status: 'online', since: 0, activities: [], afk: false },
        compress: false,
        client_state: {
          guild_versions: {},
          highest_last_message_id: '0',
          read_state_version: 0,
          user_guild_settings_version: -1,
          user_settings_version: -1,
          private_channels_version: '0',
          api_code_version: 0,
        },
      },
    });
  }

  private startHeartbeat(interval: number): void {
    this.clearHeartbeatTimers();
    this.heartbeatAcked = true;
    // The first beat is jittered so many clients do not beat in lockstep.
    this.heartbeatInitialTimer = setTimeout(() => {
      this.heartbeatInitialTimer = null;
      this.sendHeartbeat();
      this.heartbeatTimer = setInterval(() => {
        if (!this.heartbeatAcked) {
          this.emit('debug', 'Heartbeat not acknowledged, reconnecting');
          this.reconnectNow();
          return;
        }
        this.sendHeartbeat();
      }, interval);
    }, Math.random() * interval);
  }

  private sendHeartbeat(): void {
    this.heartbeatAcked = false;
    this.send({ op: GatewayOpCode.HEARTBEAT, d: this.sequence });
  }

  private send(data: unknown): void {
    if (this.ws?.readyState === WebSocket.OPEN) {
      this.ws.send(JSON.stringify(data));
    }
  }

  private reconnectNow(): void {
    this.teardown(RESUMABLE_CLOSE_CODE);
    if (!this.destroyed) this.openSocket();
  }

  private scheduleReconnect(): void {
    const delay =
      Math.min(1000 * 2 ** this.reconnectAttempts, MAX_RECONNECT_DELAY_MS) +
      Math.random() * 1000;
    this.reconnectAttempts++;
    this.emit('debug', `Reconnecting in ${Math.round(delay)} ms`);
    this.reconnectTimer = setTimeout(() => this.openSocket(), delay);
  }

  private clearHeartbeatTimers(): void {
    if (this.heartbeatInitialTimer) clearTimeout(this.heartbeatInitialTimer);
    if (this.heartbeatTimer) clearInterval(this.heartbeatTimer);
    this.heartbeatInitialTimer = null;
    this.heartbeatTimer = null;
  }

  /** Stops timers and drops the socket without firing its close handler. */
  private teardown(closeCode?: number): void {
    this.clearHeartbeatTimers();
    if (this.reconnectTimer) clearTimeout(this.reconnectTimer);
    this.reconnectTimer = null;
    if (!this.ws) return;
    this.ws.removeAllListeners();
    // Keep a no-op error listener: closing a CONNECTING socket emits 'error'.
    this.ws.on('error', () => {});
    if (
      closeCode !== undefined &&
      (this.ws.readyState === WebSocket.OPEN ||
        this.ws.readyState === WebSocket.CONNECTING)
    ) {
      this.ws.close(closeCode);
    }
    this.ws = null;
  }
}

const parsePayload = (text: string) => {
  try {
    return JSON.parse(text) as GatewayPayload;
  } catch {
    return null;
  }
};
