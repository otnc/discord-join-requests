import { EventEmitter } from 'node:events';

/** Used when the lookup is off or fails. Checked against the live services on 2026-12-18. */
export const FALLBACK_CHROME_MAJOR_VERSION = 160;
export const FALLBACK_CLIENT_BUILD_NUMBER = 697750;

const LOOKUP_TIMEOUT_MS = 5000;
const REFRESH_AFTER_MS = 30 * 60_000;
const BUILD_NUMBER_PATTERN = /"BUILD_NUMBER":\s*"(\d+)"/;

/**
 * The client description sent as the IDENTIFY `properties` and, base64-encoded,
 * as the REST `X-Super-Properties` header. `browser_user_agent` is also the
 * `User-Agent` header of REST requests and the Gateway handshake.
 */
export interface ClientProperties {
  os: string;
  browser: string;
  device: string;
  system_locale: string;
  browser_user_agent: string;
  browser_version: string;
  os_version: string;
  referrer: string;
  referring_domain: string;
  referrer_current: string;
  referring_domain_current: string;
  release_channel: string;
  client_build_number?: number;
  client_event_source: null;
  [key: string]: unknown;
}

export interface ClientIdentityOptions {
  /**
   * Fields merged over the defaults. Set these to the values another client on
   * the same token sends, so both describe the same client.
   */
  properties?: Partial<ClientProperties>;
  /**
   * Look up the current Discord web client build number (from discord.com/login)
   * and the current stable Chrome version (from Google's version history API)
   * instead of using the bundled values (default: true). Fields set in
   * `properties` are never looked up.
   */
  lookup?: boolean;
}

export interface ResolvedIdentity {
  properties: ClientProperties;
  userAgent: string;
  superProperties: string;
}

/**
 * Fetches the build number the Discord web client currently reports.
 * @throws when discord.com/login fails or no longer embeds `BUILD_NUMBER`.
 */
export const fetchClientBuildNumber = async (signal?: AbortSignal) => {
  const response = await fetch('https://discord.com/login', {
    headers: {
      'User-Agent': chromeUserAgent(FALLBACK_CHROME_MAJOR_VERSION),
      Accept: 'text/html',
    },
    signal,
  });
  if (!response.ok) {
    throw new Error(`discord.com/login answered ${response.status}`);
  }
  const match = BUILD_NUMBER_PATTERN.exec(await response.text());
  if (!match)
    throw new Error('discord.com/login no longer embeds BUILD_NUMBER');
  return Number(match[1]);
};

/**
 * Fetches the major version of the current stable Chrome for Windows.
 * @throws when Google's version history API fails.
 */
export const fetchChromeMajorVersion = async (signal?: AbortSignal) => {
  const response = await fetch(
    'https://versionhistory.googleapis.com/v1/chrome/platforms/win/channels/stable/versions?pageSize=1',
    { signal },
  );
  if (!response.ok) {
    throw new Error(`Chrome version history answered ${response.status}`);
  }
  const { versions } = (await response.json()) as {
    versions: { version: string }[];
  };
  const major = Number.parseInt(versions[0]?.version ?? '', 10);
  if (Number.isNaN(major)) {
    throw new Error('Chrome version history returned no version');
  }
  return major;
};

/**
 * Builds the client properties. Chrome reports only its major version in the
 * user agent, so `160` becomes `Chrome/160.0.0.0`.
 */
export const buildClientProperties = (
  chromeMajorVersion: number,
  clientBuildNumber: number | undefined,
  overrides: Partial<ClientProperties> = {},
): ClientProperties => ({
  os: 'Windows',
  browser: 'Chrome',
  device: '',
  system_locale: 'en-US',
  browser_user_agent: chromeUserAgent(chromeMajorVersion),
  browser_version: `${chromeMajorVersion}.0.0.0`,
  os_version: '10',
  referrer: '',
  referring_domain: '',
  referrer_current: '',
  referring_domain_current: '',
  release_channel: 'stable',
  ...(clientBuildNumber === undefined
    ? {}
    : { client_build_number: clientBuildNumber }),
  client_event_source: null,
  ...overrides,
});

const chromeUserAgent = (major: number) =>
  `Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/${major}.0.0.0 Safari/537.36`;

/**
 * Resolves one client description shared by REST and the Gateway, so the two
 * never describe different clients. The lookup is cached for 30 minutes and
 * concurrent callers share one request; it never rejects, falling back to
 * the bundled values and reporting why through `debug`.
 */
export class ClientIdentity extends EventEmitter<{ debug: [message: string] }> {
  private readonly overrides: Partial<ClientProperties>;
  private readonly lookup: boolean;
  private cached: { value: ResolvedIdentity; resolvedAt: number } | null = null;
  private inflight: Promise<ResolvedIdentity> | null = null;

  constructor(options: ClientIdentityOptions = {}) {
    super();
    this.overrides = options.properties ?? {};
    this.lookup = options.lookup ?? true;
  }

  get(): Promise<ResolvedIdentity> {
    if (this.cached && Date.now() - this.cached.resolvedAt < REFRESH_AFTER_MS) {
      return Promise.resolve(this.cached.value);
    }
    this.inflight ??= this.resolve().finally(() => {
      this.inflight = null;
    });
    return this.inflight;
  }

  private async resolve() {
    const [build, chrome] = await Promise.allSettled([
      this.lookup && this.overrides.client_build_number === undefined
        ? fetchClientBuildNumber(AbortSignal.timeout(LOOKUP_TIMEOUT_MS))
        : Promise.resolve(FALLBACK_CLIENT_BUILD_NUMBER),
      this.lookup && this.overrides.browser_user_agent === undefined
        ? fetchChromeMajorVersion(AbortSignal.timeout(LOOKUP_TIMEOUT_MS))
        : Promise.resolve(FALLBACK_CHROME_MAJOR_VERSION),
    ]);
    if (build.status === 'rejected') {
      this.emit(
        'debug',
        `Using bundled client build number ${FALLBACK_CLIENT_BUILD_NUMBER}: ${build.reason}`,
      );
    }
    if (chrome.status === 'rejected') {
      this.emit(
        'debug',
        `Using bundled Chrome ${FALLBACK_CHROME_MAJOR_VERSION}: ${chrome.reason}`,
      );
    }
    const properties = buildClientProperties(
      chrome.status === 'fulfilled'
        ? chrome.value
        : FALLBACK_CHROME_MAJOR_VERSION,
      build.status === 'fulfilled' ? build.value : FALLBACK_CLIENT_BUILD_NUMBER,
      this.overrides,
    );
    const value = {
      properties,
      userAgent: properties.browser_user_agent,
      superProperties: Buffer.from(JSON.stringify(properties)).toString(
        'base64',
      ),
    };
    this.cached = { value, resolvedAt: Date.now() };
    return value;
  }
}
