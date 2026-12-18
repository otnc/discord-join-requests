import type { FormFieldType } from '../constants.js';
import type { APIFormField } from '../types.js';

/** One question in a server's join-request form. */
export class FormField {
  readonly type: FormFieldType;
  readonly label: string;
  readonly required: boolean;
  readonly description: string | null;
  readonly placeholder: string | null;
  /** Options of a MULTIPLE_CHOICE question; empty for other types. */
  readonly choices: string[];

  constructor(readonly raw: APIFormField) {
    this.type = raw.field_type;
    this.label = raw.label;
    this.required = raw.required;
    this.description = raw.description ?? null;
    this.placeholder = raw.placeholder ?? null;
    this.choices = raw.choices ?? [];
  }

  toJSON() {
    return this.raw;
  }
}
