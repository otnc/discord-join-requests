import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { JoinRequestsClient } from '../dist/index.mjs';

// These tests drive the client through the events its Gateway emits,
// so no network connection is opened.
const createClient = (options) => {
  const client = new JoinRequestsClient(options);
  const gateway = client['gateway'];
  const subscribed = [];
  gateway.subscribeGuild = (guildId, channelId) =>
    subscribed.push([guildId, channelId]);
  return { client, gateway, subscribed };
};

const readyData = {
  session_id: 's',
  resume_gateway_url: 'wss://resume',
  user: { id: 'me', username: 'mod' },
};

describe('JoinRequestsClient', () => {
  it('turns GUILD_JOIN_REQUEST_CREATE into a joinRequestCreate JoinRequest', () => {
    const { client, gateway } = createClient();
    const received = [];
    client.on('joinRequestCreate', (request) => received.push(request));
    gateway.emit('dispatch', 'GUILD_JOIN_REQUEST_CREATE', {
      guild_id: 'g1',
      status: 'SUBMITTED',
      request: {
        id: 'r1',
        user_id: 'u1',
        guild_id: 'g1',
        created_at: '2026-01-02T03:04:05.000Z',
        form_responses: [
          {
            field_type: 'MULTIPLE_CHOICE',
            label: 'Pick',
            required: true,
            choices: ['a', 'b'],
            response: 1,
          },
        ],
      },
    });
    assert.equal(received.length, 1);
    assert.equal(received[0].id, 'r1');
    assert.equal(received[0].status, 'SUBMITTED');
    assert.equal(received[0].responses[0].answer, 'b');
  });

  it('handleDispatch() feeds events from another connection without a Gateway', () => {
    const client = new JoinRequestsClient();
    const received = [];
    client.on('joinRequestUpdate', (request) => received.push(request));
    client.handleDispatch('GUILD_JOIN_REQUEST_UPDATE', {
      guild_id: 'g1',
      status: 'APPROVED',
      request: {
        id: 'r1',
        user_id: 'u1',
        guild_id: 'g1',
        created_at: '2026-01-02T03:04:05.000Z',
      },
    });
    assert.equal(received.length, 1);
    assert.equal(received[0].status, 'APPROVED');
    assert.equal(client.isReady(), false);
  });

  it('turns GUILD_JOIN_REQUEST_DELETE into camelCase ids', () => {
    const { client, gateway } = createClient();
    const received = [];
    client.on('joinRequestDelete', (deleted) => received.push(deleted));
    gateway.emit('dispatch', 'GUILD_JOIN_REQUEST_DELETE', {
      id: 'r1',
      guild_id: 'g1',
      user_id: 'u1',
    });
    assert.deepEqual(received, [{ id: 'r1', guildId: 'g1', userId: 'u1' }]);
  });

  it('reports a malformed join request as an error instead of throwing', () => {
    const { client, gateway } = createClient();
    const errors = [];
    client.on('error', (error) => errors.push(error));
    client.on('joinRequestCreate', () => assert.fail('must not emit'));
    gateway.emit('dispatch', 'GUILD_JOIN_REQUEST_CREATE', {
      guild_id: 'g1',
      request: { id: 'r1', user_id: 'u1', guild_id: 'g1', created_at: '' },
    });
    assert.equal(errors.length, 1);
    assert.ok(errors[0].cause instanceof TypeError);
  });

  it('subscribes configured guilds on every ready and resume, but emits ready once', () => {
    const { client, gateway, subscribed } = createClient({ guilds: ['g1'] });
    let readyCount = 0;
    client.on('ready', () => readyCount++);

    gateway.emit('ready', readyData);
    client.subscribe('g2', 'c2');
    gateway.emit('resumed');
    gateway.emit('ready', readyData);

    assert.equal(readyCount, 1);
    assert.equal(client.user.id, 'me');
    assert.deepEqual(subscribed, [
      ['g1', undefined],
      ['g2', 'c2'],
      ['g1', undefined],
      ['g2', 'c2'],
      ['g1', undefined],
      ['g2', 'c2'],
    ]);
  });

  it('login() rejects with the fatal Gateway error', async () => {
    const { client, gateway } = createClient();
    const fatal = new Error('Gateway closed with 4004');
    gateway.connect = () => queueMicrotask(() => gateway.emit('fatal', fatal));
    await assert.rejects(client.login('bad-token'), (error) => error === fatal);
    assert.equal(client.isReady(), false);
  });
});
