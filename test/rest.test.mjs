import assert from 'node:assert/strict';
import { afterEach, describe, it } from 'node:test';
import {
  DiscordAPIError,
  DiscordRestClient,
  JoinRequestsClient,
  RateLimitError,
} from '../dist/index.mjs';

const realFetch = globalThis.fetch;
afterEach(() => {
  globalThis.fetch = realFetch;
});

/**
 * Replaces fetch with one that answers each Discord API call from `responses`
 * in order. The client identity lookups get fixed answers and are not recorded.
 */
const stubFetch = (responses) => {
  const calls = [];
  globalThis.fetch = async (url, init) => {
    if (String(url) === 'https://discord.com/login') {
      return new Response('{"BUILD_NUMBER":"123456"}');
    }
    if (String(url).startsWith('https://versionhistory.googleapis.com/')) {
      return Response.json({ versions: [{ version: '161.0.7000.1' }] });
    }
    calls.push({ url: String(url), init });
    const next = responses[calls.length - 1];
    if (!next) throw new Error(`unexpected fetch #${calls.length}`);
    return new Response(
      next.body === undefined ? null : JSON.stringify(next.body),
      { status: next.status },
    );
  };
  return calls;
};

const joinRequest = {
  id: 'r1',
  user_id: 'u1',
  guild_id: 'g1',
  created_at: '2026-01-02T03:04:05.000Z',
  application_status: 'SUBMITTED',
};

describe('DiscordRestClient.request', () => {
  it('waits and retries after a 429, then returns the result', async () => {
    const calls = stubFetch([
      { status: 429, body: { retry_after: 0, global: false } },
      { status: 200, body: { guild_join_requests: [] } },
    ]);
    const rest = new DiscordRestClient({ token: 't' });
    assert.deepEqual(await rest.getJoinRequests('g1'), {
      guild_join_requests: [],
    });
    assert.equal(calls.length, 2);
  });

  it('throws RateLimitError once retries are used up', async () => {
    const calls = stubFetch([
      { status: 429, body: { retry_after: 0, global: true } },
      { status: 429, body: { retry_after: 0, global: true } },
    ]);
    const rest = new DiscordRestClient({ token: 't', retries: 1 });
    await assert.rejects(rest.getJoinRequests('g1'), (error) => {
      assert.ok(error instanceof RateLimitError);
      assert.equal(error.status, 429);
      assert.equal(error.global, true);
      return true;
    });
    assert.equal(calls.length, 2);
  });

  it('throws DiscordAPIError with status and Discord code without retrying', async () => {
    const calls = stubFetch([
      {
        status: 404,
        body: {
          code: 10068,
          message: 'Unknown Guild Member Verification Form',
        },
      },
    ]);
    const rest = new DiscordRestClient({ token: 't' });
    await assert.rejects(rest.getMemberVerification('g1'), (error) => {
      assert.ok(error instanceof DiscordAPIError);
      assert.equal(error.status, 404);
      assert.equal(error.code, 10068);
      assert.match(error.message, /not enabled on this server/);
      return true;
    });
    assert.equal(calls.length, 1);
  });

  it('sends the token and drops undefined query values', async () => {
    const calls = stubFetch([
      { status: 200, body: { guild_join_requests: [] } },
    ]);
    const rest = new DiscordRestClient({ token: 'secret', apiVersion: 10 });
    await rest.getJoinRequests('g1', {
      status: 'SUBMITTED',
      before: undefined,
    });
    assert.equal(
      calls[0].url,
      'https://discord.com/api/v10/guilds/g1/requests?status=SUBMITTED',
    );
    assert.equal(calls[0].init.headers.Authorization, 'secret');
  });

  it('refuses to send a request without a token', async () => {
    const calls = stubFetch([]);
    await assert.rejects(
      new DiscordRestClient().getJoinRequests('g1'),
      /No token/,
    );
    assert.equal(calls.length, 0);
  });
});

describe('JoinRequestManager.reject', () => {
  it('accepts a reason of exactly 160 characters', async () => {
    const calls = stubFetch([
      { status: 200, body: { ...joinRequest, application_status: 'REJECTED' } },
    ]);
    const client = new JoinRequestsClient();
    client.rest.setToken('t');
    const request = await client.joinRequests.reject(
      'g1',
      'u1',
      'x'.repeat(160),
    );
    assert.equal(request.status, 'REJECTED');
    assert.deepEqual(JSON.parse(calls[0].init.body), {
      action: 'REJECTED',
      rejection_reason: 'x'.repeat(160),
    });
  });

  it('rejects a 161-character reason before sending anything', async () => {
    const calls = stubFetch([]);
    const client = new JoinRequestsClient();
    client.rest.setToken('t');
    await assert.rejects(
      client.joinRequests.reject('g1', 'u1', 'x'.repeat(161)),
      RangeError,
    );
    assert.equal(calls.length, 0);
  });

  it('JoinRequest.approve() acts on its own server and user', async () => {
    const calls = stubFetch([
      { status: 200, body: { guild_join_requests: [joinRequest] } },
      { status: 200, body: { ...joinRequest, application_status: 'APPROVED' } },
    ]);
    const client = new JoinRequestsClient();
    client.rest.setToken('t');
    const [pending] = await client.joinRequests.fetch('g1');
    const approved = await pending.approve();
    assert.equal(approved.status, 'APPROVED');
    assert.equal(calls[1].init.method, 'PATCH');
    assert.match(calls[1].url, /\/guilds\/g1\/requests\/u1$/);
    assert.deepEqual(JSON.parse(calls[1].init.body), { action: 'APPROVED' });
  });
});
