import { FormFieldType } from '../constants.js';
import type { APIFormResponse } from '../types.js';
import { FormField } from './FormField.js';

/** An applicant's answer to one {@link FormField}. */
export class FormResponse extends FormField {
  /**
   * The answer as text: the typed text, or the chosen option's label for
   * MULTIPLE_CHOICE. `null` for TERMS and for unanswered questions.
   */
  readonly answer: string | null;

  constructor(override readonly raw: APIFormResponse) {
    super(raw);
    this.answer = resolveAnswer(raw);
  }
}

const resolveAnswer = (raw: APIFormResponse) => {
  switch (raw.field_type) {
    case FormFieldType.Terms:
      return null;
    case FormFieldType.MultipleChoice: {
      if (raw.values && raw.values.length > 0) return raw.values.join(', ');
      // Discord sends the selected option as an index into `choices`.
      if (typeof raw.response === 'number') {
        return raw.choices?.[raw.response] ?? null;
      }
      return typeof raw.response === 'string' ? raw.response : null;
    }
    case FormFieldType.TextInput:
    case FormFieldType.Paragraph:
    default: {
      const text = typeof raw.response === 'string' ? raw.response.trim() : '';
      return text || null;
    }
  }
};
