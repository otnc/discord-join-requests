// Raw shapes Discord sends and accepts. The `API` prefix marks snake_case wire data;
// the camelCase classes under structures/ are what the client hands to users.

import type { FormFieldType, JoinRequestStatus } from './constants.js';

/** Discord API versions this library can target. v9 matches the official client. */
export type DiscordApiVersion = 9 | 10;

export interface APIUser {
  id: string;
  username: string;
  global_name?: string | null;
  discriminator?: string;
  avatar?: string | null;
  bot?: boolean;
}

export interface APIFormField {
  field_type: FormFieldType;
  label: string;
  required: boolean;
  description?: string | null;
  placeholder?: string | null;
  choices?: string[];
  automations?: unknown;
}

export interface APIFormResponse extends APIFormField {
  /** A string for text fields, an index into `choices` for MULTIPLE_CHOICE, `true` for TERMS. */
  response?: string | number | boolean | null;
  values?: string[];
}

export interface APIMemberVerification {
  version: string;
  description?: string | null;
  form_fields: APIFormField[];
}

export interface APIJoinRequest {
  id: string;
  user_id: string;
  guild_id: string;
  created_at: string;
  application_status?: JoinRequestStatus;
  status?: JoinRequestStatus;
  rejection_reason?: string | null;
  actioned_at?: string | null;
  actioned_by_user?: APIUser | null;
  last_seen?: string | null;
  interview_channel_id?: string | null;
  form_responses?: APIFormResponse[];
  user?: APIUser;
}

export interface APIJoinRequestList {
  guild_join_requests: APIJoinRequest[];
  total?: number;
}

export interface APIActionJoinRequestBody {
  action: 'APPROVED' | 'REJECTED';
  rejection_reason?: string;
}

/** `d` of GUILD_JOIN_REQUEST_CREATE and GUILD_JOIN_REQUEST_UPDATE. */
export interface GatewayJoinRequestPayload {
  guild_id: string;
  status: JoinRequestStatus;
  request: APIJoinRequest;
}

/** `d` of GUILD_JOIN_REQUEST_DELETE. */
export interface GatewayJoinRequestDeletePayload {
  id: string;
  guild_id: string;
  user_id: string;
}
