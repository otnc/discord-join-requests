import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  FormResponse,
  JoinRequest,
  JoinRequestsClient,
} from '../dist/index.mjs';

describe('FormResponse.answer', () => {
  const choices = ['Red', 'Green', 'Blue'];
  const cases = [
    {
      name: 'multiple choice index resolves to the choice label',
      raw: { field_type: 'MULTIPLE_CHOICE', choices, response: 1 },
      answer: 'Green',
    },
    {
      name: 'multiple choice index 0 is a valid selection',
      raw: { field_type: 'MULTIPLE_CHOICE', choices, response: 0 },
      answer: 'Red',
    },
    {
      name: 'multiple choice values take priority over the index',
      raw: {
        field_type: 'MULTIPLE_CHOICE',
        choices,
        response: 0,
        values: ['Blue', 'Green'],
      },
      answer: 'Blue, Green',
    },
    {
      name: 'multiple choice index out of range is unanswered',
      raw: { field_type: 'MULTIPLE_CHOICE', choices, response: 3 },
      answer: null,
    },
    {
      name: 'text answer is trimmed',
      raw: { field_type: 'TEXT_INPUT', response: '  hello  ' },
      answer: 'hello',
    },
    {
      name: 'whitespace-only paragraph is unanswered',
      raw: { field_type: 'PARAGRAPH', response: ' \n ' },
      answer: null,
    },
    {
      name: 'terms have no text answer',
      raw: { field_type: 'TERMS', response: true },
      answer: null,
    },
  ];
  for (const { name, raw, answer } of cases) {
    it(name, () => {
      const response = new FormResponse({ label: 'Q', required: true, ...raw });
      assert.equal(response.answer, answer);
    });
  }
});

describe('JoinRequest', () => {
  const client = new JoinRequestsClient();
  const raw = {
    id: 'r1',
    user_id: 'u1',
    guild_id: 'g1',
    created_at: '2026-01-02T03:04:05.000Z',
    application_status: 'SUBMITTED',
    form_responses: [],
  };

  it('prefers the status sent beside the request in Gateway events', () => {
    const request = new JoinRequest(client, raw, 'APPROVED');
    assert.equal(request.status, 'APPROVED');
    assert.equal(request.pending, false);
  });

  it('reads application_status, then status, from the request object', () => {
    assert.equal(new JoinRequest(client, raw).status, 'SUBMITTED');
    const { application_status, ...withoutApplicationStatus } = raw;
    assert.equal(
      new JoinRequest(client, {
        ...withoutApplicationStatus,
        status: 'REJECTED',
      }).status,
      'REJECTED',
    );
  });

  it('throws when no status is present', () => {
    const { application_status, ...withoutStatus } = raw;
    assert.throws(() => new JoinRequest(client, withoutStatus), TypeError);
  });

  it('converts timestamps and the user to camelCase structures', () => {
    const request = new JoinRequest(client, {
      ...raw,
      user: { id: 'u1', username: 'alice', global_name: null },
    });
    assert.equal(request.createdAt.toISOString(), raw.created_at);
    assert.equal(request.actionedAt, null);
    assert.equal(request.user.displayName, 'alice');
    assert.equal(`${request.user}`, '<@u1>');
  });
});
