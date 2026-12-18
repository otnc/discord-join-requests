import { JoinRequestStatus } from '../constants.js';
import type { JoinRequestsClient } from '../client.js';
import type { APIJoinRequest } from '../types.js';
import { FormResponse } from './FormResponse.js';
import { User } from './User.js';

/**
 * A user's request to join a server, with their form answers.
 *
 * @example
 * ```ts
 * client.on('joinRequestCreate', async (request) => {
 *   for (const { label, answer } of request.responses) console.log(label, answer);
 *   if (request.responses.every((r) => !r.required || r.answer !== null)) {
 *     await request.approve();
 *   } else {
 *     await request.reject('Please answer every question.');
 *   }
 * });
 * ```
 */
export class JoinRequest {
  readonly id: string;
  readonly guildId: string;
  readonly userId: string;
  /** The applicant. `null` when Discord did not include the user object. */
  readonly user: User | null;
  readonly status: JoinRequestStatus;
  readonly createdAt: Date;
  readonly actionedAt: Date | null;
  readonly actionedBy: User | null;
  readonly rejectionReason: string | null;
  readonly responses: FormResponse[];

  /**
   * @param status Gateway events carry the status beside the request object,
   * and it takes precedence over the fields inside it.
   */
  constructor(
    readonly client: JoinRequestsClient,
    readonly raw: APIJoinRequest,
    status?: JoinRequestStatus,
  ) {
    const resolvedStatus = status ?? raw.application_status ?? raw.status;
    if (resolvedStatus === undefined) {
      throw new TypeError(`Join request ${raw.id} has no status.`);
    }
    this.id = raw.id;
    this.guildId = raw.guild_id;
    this.userId = raw.user_id;
    this.user = raw.user ? new User(raw.user) : null;
    this.status = resolvedStatus;
    this.createdAt = new Date(raw.created_at);
    this.actionedAt = raw.actioned_at ? new Date(raw.actioned_at) : null;
    this.actionedBy = raw.actioned_by_user
      ? new User(raw.actioned_by_user)
      : null;
    this.rejectionReason = raw.rejection_reason ?? null;
    this.responses = (raw.form_responses ?? []).map(
      (response) => new FormResponse(response),
    );
  }

  /** Whether the request is waiting for a moderator (status SUBMITTED). */
  get pending() {
    return this.status === JoinRequestStatus.Submitted;
  }

  /** Approves the request. Resolves with the updated request. */
  approve() {
    return this.client.joinRequests.approve(this.guildId, this.userId);
  }

  /**
   * Rejects the request. Resolves with the updated request.
   * @param reason Shown to the applicant; at most 160 characters.
   */
  reject(reason?: string) {
    return this.client.joinRequests.reject(this.guildId, this.userId, reason);
  }

  toJSON() {
    return this.raw;
  }
}
