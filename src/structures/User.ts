import type { APIUser } from '../types.js';

/** A Discord user, as attached to a join request. */
export class User {
  readonly id: string;
  readonly username: string;
  readonly globalName: string | null;
  readonly avatar: string | null;
  readonly bot: boolean;

  constructor(readonly raw: APIUser) {
    this.id = raw.id;
    this.username = raw.username;
    this.globalName = raw.global_name ?? null;
    this.avatar = raw.avatar ?? null;
    this.bot = raw.bot ?? false;
  }

  /** The display name if set, otherwise the username. */
  get displayName() {
    return this.globalName ?? this.username;
  }

  /** CDN URL of the avatar, or `null` when the user has the default avatar. */
  avatarURL(size = 128) {
    if (this.avatar === null) return null;
    const extension = this.avatar.startsWith('a_') ? 'gif' : 'png';
    return `https://cdn.discordapp.com/avatars/${this.id}/${this.avatar}.${extension}?size=${size}`;
  }

  /** A mention, so `${user}` in a message pings or links the user. */
  toString() {
    return `<@${this.id}>`;
  }

  toJSON() {
    return this.raw;
  }
}
