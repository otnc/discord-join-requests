import assert from 'node:assert/strict';
import { afterEach, describe, it } from 'node:test';
import {
  ClientIdentity,
  DiscordRestClient,
  FALLBACK_CHROME_MAJOR_VERSION,
  FALLBACK_CLIENT_BUILD_NUMBER,
  JoinRequestsClient,
} from '../dist/index.mjs';

const realFetch = globalThis.fetch;
afterEach(() => {
  globalThis.fetch = realFetch;
});

/** Answers the two lookups with `login` / `chrome` (a Response factory or an Error). */
const stubLookups = ({ login, chrome, api } = {}) => {
  const calls = [];
  globalThis.fetch = async (url, init) => {
    calls.push({ url: String(url), init });
    const answer = String(url).startsWith('https://discord.com/login')
      ? login
      : String(url).startsWith('https://versionhistory.googleapis.com/')
        ? chrome
        : api;
    if (answer instanceof Error) throw answer;
    return answer();
  };
  return calls;
};

const decode = (header) =>
  JSON.parse(Buffer.from(header, 'base64').toString('utf8'));

describe('ClientIdentity', () => {
  it('uses the looked-up build number and Chrome major version', async () => {
    stubLookups({
      login: () => new Response('<script>{"BUILD_NUMBER":"700123"}</script>'),
      chrome: () => Response.json({ versions: [{ version: '161.0.7000.12' }] }),
    });
    const { properties, userAgent, superProperties } =
      await new ClientIdentity().get();
    assert.equal(properties.client_build_number, 700123);
    assert.equal(properties.browser_version, '161.0.0.0');
    assert.match(userAgent, /Chrome\/161\.0\.0\.0 Safari/);
    assert.deepEqual(decode(superProperties), properties);
  });

  it('falls back to the bundled values and reports each failure through debug', async () => {
    stubLookups({
      login: () => new Response('<html>no build number</html>'),
      chrome: new Error('offline'),
    });
    const identity = new ClientIdentity();
    const messages = [];
    identity.on('debug', (message) => messages.push(message));
    const { properties } = await identity.get();
    assert.equal(properties.client_build_number, FALLBACK_CLIENT_BUILD_NUMBER);
    assert.equal(
      properties.browser_version,
      `${FALLBACK_CHROME_MAJOR_VERSION}.0.0.0`,
    );
    assert.equal(messages.length, 2);
    assert.match(messages[0], /BUILD_NUMBER/);
    assert.match(messages[1], /offline/);
  });

  it('does not look up fields set in properties', async () => {
    const calls = stubLookups();
    const { properties, userAgent } = await new ClientIdentity({
      properties: {
        browser: 'Discord Client',
        browser_user_agent: 'Custom/1.0',
        client_build_number: 455964,
      },
    }).get();
    assert.equal(calls.length, 0);
    assert.equal(userAgent, 'Custom/1.0');
    assert.equal(properties.browser, 'Discord Client');
    assert.equal(properties.client_build_number, 455964);
  });

  it('makes no requests with lookup off', async () => {
    const calls = stubLookups();
    const { properties } = await new ClientIdentity({ lookup: false }).get();
    assert.equal(calls.length, 0);
    assert.equal(properties.client_build_number, FALLBACK_CLIENT_BUILD_NUMBER);
  });

  it('shares one lookup between concurrent callers and caches the result', async () => {
    const calls = stubLookups({
      login: () => new Response('{"BUILD_NUMBER":"1"}'),
      chrome: () => Response.json({ versions: [{ version: '150.0.0.0' }] }),
    });
    const identity = new ClientIdentity();
    const [first, second] = await Promise.all([identity.get(), identity.get()]);
    const third = await identity.get();
    assert.equal(calls.length, 2);
    assert.equal(first, second);
    assert.equal(first, third);
  });
});

describe('REST and the client share one identity', () => {
  it('sends the resolved User-Agent and X-Super-Properties', async () => {
    const calls = stubLookups({
      api: () => Response.json({ guild_join_requests: [] }),
    });
    const identity = new ClientIdentity({
      lookup: false,
      properties: { browser_user_agent: 'Custom/1.0', system_locale: 'ja' },
    });
    await new DiscordRestClient({ token: 't', identity }).getJoinRequests('g1');
    const { headers } = calls[0].init;
    assert.equal(headers['User-Agent'], 'Custom/1.0');
    assert.equal(decode(headers['X-Super-Properties']).system_locale, 'ja');
  });

  it('client options reach the REST headers', async () => {
    const calls = stubLookups({
      api: () => Response.json({ guild_join_requests: [] }),
    });
    const client = new JoinRequestsClient({
      lookupClientInfo: false,
      properties: { browser: 'Discord Client' },
    });
    client.rest.setToken('t');
    await client.joinRequests.fetch('g1');
    assert.equal(client.rest.identity, client.identity);
    assert.equal(
      decode(calls[0].init.headers['X-Super-Properties']).browser,
      'Discord Client',
    );
  });
});
