/**
 * Status of a join request.
 *
 * @example
 * ```ts
 * if (request.status === JoinRequestStatus.Submitted) await request.approve();
 * ```
 */
export const JoinRequestStatus = {
  Started: 'STARTED',
  Submitted: 'SUBMITTED',
  Approved: 'APPROVED',
  Rejected: 'REJECTED',
} as const;
export type JoinRequestStatus =
  (typeof JoinRequestStatus)[keyof typeof JoinRequestStatus];

/** Kind of question in a server's join-request form. */
export const FormFieldType = {
  Terms: 'TERMS',
  TextInput: 'TEXT_INPUT',
  Paragraph: 'PARAGRAPH',
  MultipleChoice: 'MULTIPLE_CHOICE',
} as const;
export type FormFieldType = (typeof FormFieldType)[keyof typeof FormFieldType];

/** Discord JSON error codes this library treats specially. */
export const DiscordErrorCode = {
  /** The server has no join-request (member verification) form. */
  UnknownGuildMemberVerificationForm: 10068,
} as const;

/** Maximum length Discord accepts for a rejection reason. */
export const MAX_REJECTION_REASON_LENGTH = 160;
