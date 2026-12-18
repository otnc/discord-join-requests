import type { APIMemberVerification } from '../types.js';
import { FormField } from './FormField.js';

/** A server's join-request form: its description and questions. */
export class VerificationForm {
  readonly guildId: string;
  readonly version: string;
  readonly description: string | null;
  readonly fields: FormField[];

  constructor(
    guildId: string,
    readonly raw: APIMemberVerification,
  ) {
    this.guildId = guildId;
    this.version = raw.version;
    this.description = raw.description ?? null;
    this.fields = raw.form_fields.map((field) => new FormField(field));
  }

  toJSON() {
    return this.raw;
  }
}
