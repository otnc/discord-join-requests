import { MAX_REJECTION_REASON_LENGTH } from '../constants.js';
import type { JoinRequestsClient } from '../client.js';
import type { JoinRequestListQuery } from '../rest.js';
import { JoinRequest } from '../structures/JoinRequest.js';
import { VerificationForm } from '../structures/VerificationForm.js';

/**
 * REST operations on join requests, available as `client.joinRequests`.
 * All methods need the account to have KICK_MEMBERS in the server.
 *
 * @example
 * ```ts
 * const pending = await client.joinRequests.fetch(guildId, { status: 'SUBMITTED' });
 * await Promise.all(pending.map((request) => request.approve()));
 * ```
 */
export class JoinRequestManager {
  constructor(readonly client: JoinRequestsClient) {}

  /**
   * Fetches up to `limit` (default 100) join requests. Page with `before` / `after`,
   * passing a request ID.
   *
   * @throws {DiscordAPIError} code 10068 when the server has no join-request form.
   */
  async fetch(guildId: string, options: JoinRequestListQuery = {}) {
    const { guild_join_requests } = await this.client.rest.getJoinRequests(
      guildId,
      options,
    );
    return guild_join_requests.map((raw) => new JoinRequest(this.client, raw));
  }

  /** Fetches the server's join-request form (its questions). */
  async fetchForm(guildId: string) {
    return new VerificationForm(
      guildId,
      await this.client.rest.getMemberVerification(guildId),
    );
  }

  async approve(guildId: string, userId: string) {
    return new JoinRequest(
      this.client,
      await this.client.rest.actionJoinRequest(guildId, userId, {
        action: 'APPROVED',
      }),
    );
  }

  /**
   * @param reason Shown to the applicant.
   * @throws {RangeError} when `reason` is longer than 160 characters, before any request is sent.
   */
  async reject(guildId: string, userId: string, reason?: string) {
    if (reason !== undefined && reason.length > MAX_REJECTION_REASON_LENGTH) {
      throw new RangeError(
        `Rejection reason must be at most ${MAX_REJECTION_REASON_LENGTH} characters (got ${reason.length}).`,
      );
    }
    return new JoinRequest(
      this.client,
      await this.client.rest.actionJoinRequest(guildId, userId, {
        action: 'REJECTED',
        ...(reason !== undefined ? { rejection_reason: reason } : {}),
      }),
    );
  }
}
