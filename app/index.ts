import 'dotenv/config';
import { promises as fs } from 'node:fs';
import path from 'node:path';
import { Client } from 'discord.js-selfbot-youtsuho-v13';
import {
  JoinRequestsClient,
  type APIJoinRequest,
  type ClientProperties,
  type FormResponse,
  type JoinRequest,
} from 'discord-join-requests';

// ---- Env ----
const TOKEN = process.env.TOKEN;
const GUILD_ID = process.env.GUILD_ID;
const CHANNEL_ID = process.env.CHANNEL_ID;

const splitCsv = (v: string | undefined): string[] =>
  (v ?? '')
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);

const MODERATOR_MEMBERS = splitCsv(process.env.MODERATOR_MEMBERS);
const MODERATOR_ROLES = splitCsv(process.env.MODERATOR_ROLES);

if (!TOKEN || !GUILD_ID || !CHANNEL_ID) {
  console.error(
    'Missing required environment variables: TOKEN, GUILD_ID, CHANNEL_ID.'
  );
  process.exit(1);
}

// ---- Storage ----
// Built file lives in app/dist/, source in app/ — both resolve requests/ at app/requests/.
const REQUESTS_DIR = path.resolve(import.meta.dirname, '..', 'requests');

interface StoredApplicant {
  id: string;
  username: string;
  global_name: string | null;
  discriminator?: string;
  avatar?: string | null;
}

interface StoredRequest {
  /** The join request as Discord sent it */
  raw: APIJoinRequest;
  /** Applicant user info fetched via discord.js-selfbot */
  applicant?: StoredApplicant;
  /** Message ID of the notification posted to CHANNEL_ID */
  notificationMessageId?: string;
  /** Outcome once a moderator replies y/n */
  outcome?: 'APPROVED' | 'REJECTED';
  outcomeAt?: string;
  outcomeBy?: string;
  rejectionReason?: string;
}

async function ensureDir(): Promise<void> {
  await fs.mkdir(REQUESTS_DIR, { recursive: true });
}

async function saveRequest(id: string, data: StoredRequest): Promise<void> {
  await fs.writeFile(
    path.join(REQUESTS_DIR, `${id}.json`),
    JSON.stringify(data, null, 2),
    'utf8'
  );
}

async function loadRequest(id: string): Promise<StoredRequest | null> {
  try {
    const txt = await fs.readFile(path.join(REQUESTS_DIR, `${id}.json`), 'utf8');
    return JSON.parse(txt) as StoredRequest;
  } catch {
    return null;
  }
}

async function loadMessageMap(): Promise<Map<string, string>> {
  const map = new Map<string, string>();
  const files = await fs.readdir(REQUESTS_DIR).catch(() => [] as string[]);
  for (const name of files) {
    if (!name.endsWith('.json')) continue;
    const id = name.slice(0, -5);
    const data = await loadRequest(id);
    if (data?.notificationMessageId && !data.outcome) {
      map.set(data.notificationMessageId, id);
    }
  }
  return map;
}

// ---- Message formatting ----
function formatAnswer(response: FormResponse): string {
  if (response.type === 'TERMS') return '✔ Agreed';
  return response.answer ?? '(no answer)';
}

function formatRequestMessage(
  request: JoinRequest,
  applicant: StoredApplicant | undefined
): string {
  const lines: string[] = [];
  lines.push('**📝 新しい参加申請 / New Join Request**', '');

  const name = applicant
    ? applicant.global_name || applicant.username
    : `User ${request.userId}`;
  lines.push(`**User:** ${name} (\`${request.userId}\`)`);
  if (applicant?.username && applicant.username !== name) {
    lines.push(`**Username:** \`${applicant.username}\``);
  }
  lines.push(`**Request ID:** \`${request.id}\``);
  lines.push(
    `**Submitted:** <t:${Math.floor(request.createdAt.getTime() / 1000)}:R>`
  );
  lines.push('');

  if (request.responses.length === 0) {
    lines.push('_No form responses._');
  } else {
    lines.push('**Answers:**');
    request.responses.forEach((response, i) => {
      lines.push(`**Q${i + 1}.** ${response.label}`);
      lines.push(`> ${formatAnswer(response).split('\n').join('\n> ')}`);
    });
  }

  lines.push(
    '',
    '↩️ このメッセージに `y` で承認 / `n` で拒否 (reply `y` to approve, `n` to reject)'
  );

  return lines.join('\n');
}

// ---- Main ----
async function main(): Promise<void> {
  await ensureDir();
  const messageMap = await loadMessageMap();
  console.log(`[startup] restored ${messageMap.size} pending notification(s)`);

  // One Gateway session for the account: discord.js-selfbot-youtsuho-v13.
  // Two sessions with different client identities on one token are a likely
  // reason Discord invalidates the token, so this library only does REST here.
  const djs = new Client({});
  // REST requests describe the same client as the selfbot: it sends this object
  // as both its IDENTIFY properties and its X-Super-Properties header.
  const jr = new JoinRequestsClient({
    properties: djs.options.ws?.properties as Partial<ClientProperties>,
  });
  jr.rest.setToken(TOKEN!);

  // Feed the selfbot's Gateway events into this library's joinRequest* events.
  djs.on('raw', (packet: { t?: string | null; d: unknown }) => {
    if (packet.t) jr.handleDispatch(packet.t, packet.d);
  });

  // Opcode 14 subscribes to the guild so join-request events arrive.
  // Sent again after every identify and resume, since a new session forgets it.
  const subscribeGuild = () => {
    djs.ws.broadcast({
      op: 14,
      d: {
        guild_id: GUILD_ID,
        typing: true,
        activities: true,
        threads: true,
        channels: { [CHANNEL_ID!]: [[0, 99]] },
      },
    });
    console.log(`[djs] subscribed to guild ${GUILD_ID}`);
  };
  djs.on('shardReady', subscribeGuild);
  djs.on('shardResume', subscribeGuild);

  djs.once('ready', () => {
    console.log(`[djs] logged in as ${djs.user?.tag ?? '(unknown)'}`);
  });

  jr.on('debug', (message) => console.log('[jr:debug]', message));
  jr.on('error', (e) => console.error('[jr] error:', e));

  // ---- Debug: log every dispatch event fed into jr ----
  jr.on('raw', (event, data) => {
    console.log(`[jr:dispatch] ${event}`);
    if (event.includes('JOIN_REQUEST')) {
      console.log(`[jr:dispatch:data]`, JSON.stringify(data, null, 2));
    }
  });

  // ---- Handle join request (CREATE or UPDATE with SUBMITTED status) ----
  const handleJoinRequest = async (request: JoinRequest) => {
    if (request.guildId !== GUILD_ID) return;
    if (!request.pending) return;

    console.log(`[joinRequest] ${request.id} from user ${request.userId}`);

    const stored: StoredRequest = { raw: request.toJSON() };
    await saveRequest(request.id, stored).catch((e) =>
      console.error('[joinRequest] save failed:', e)
    );

    // Extract user info from the gateway payload (no need to fetch separately)
    if (request.user) {
      stored.applicant = {
        id: request.user.id,
        username: request.user.username,
        global_name: request.user.globalName,
        avatar: request.user.avatar,
      };
    } else {
      // Fallback: try fetching via discord.js-selfbot
      try {
        const user = await djs.users.fetch(request.userId);
        stored.applicant = {
          id: user.id,
          username: user.username,
          global_name: user.globalName ?? null,
          discriminator: user.discriminator,
          avatar: user.avatar,
        };
      } catch (e) {
        console.warn('[joinRequest] user fetch failed:', (e as Error).message);
      }
    }

    try {
      const channel = await djs.channels.fetch(CHANNEL_ID!);
      if (!channel || !channel.isText()) {
        throw new Error(`Channel ${CHANNEL_ID} is not text-based or not accessible.`);
      }

      const notif = await channel.send({
        content: formatRequestMessage(request, stored.applicant),
        allowedMentions: { parse: [] },
      });

      stored.notificationMessageId = notif.id;
      messageMap.set(notif.id, request.id);
      await saveRequest(request.id, stored);
      console.log(`[joinRequest] posted notification ${notif.id}`);
    } catch (e) {
      console.error('[joinRequest] post failed:', e);
    }
  };

  jr.on('joinRequestCreate', handleJoinRequest);
  jr.on('joinRequestUpdate', handleJoinRequest);

  // ---- Reply with y/n: approve/reject via jr ----
  djs.on('messageCreate', async (msg) => {
    if (msg.author.bot) return;
    if (msg.guildId !== GUILD_ID) return;
    if (msg.channelId !== CHANNEL_ID) return;

    const refId = msg.reference?.messageId;
    if (!refId) return;

    const requestId = messageMap.get(refId);
    if (!requestId) return;

    const stored = await loadRequest(requestId);
    if (!stored || stored.outcome) return;

    if (MODERATOR_MEMBERS.length > 0 || MODERATOR_ROLES.length > 0) {
      const memberAllowed = MODERATOR_MEMBERS.includes(msg.author.id);
      const roleAllowed = MODERATOR_ROLES.some((r) =>
        msg.member?.roles.cache.has(r) ?? false
      );
      if (!memberAllowed && !roleAllowed) {
        console.log(
          `[reply] ignoring non-moderator ${msg.author.id} (${msg.author.username})`
        );
        return;
      }
    }

    const content = msg.content.trim();
    const lower = content.toLowerCase();
    const approve = lower === 'y' || lower === 'yes' || lower === '承認';
    // reject: "n", "no", "拒否" optionally followed by a space and rejection reason
    const rejectMatch = content.match(/^(?:n|no|拒否)(?:\s+(.+))?$/is);
    const reject = rejectMatch !== null;
    if (!approve && !reject) return;

    const rejectionReason = rejectMatch?.[1]?.trim() || undefined;

    const { guild_id, user_id } = stored.raw;
    console.log(`[reply] ${approve ? 'approving' : 'rejecting'} request ${requestId} (guild=${guild_id}, user=${user_id})${rejectionReason ? ` reason: ${rejectionReason}` : ''}`);

    try {
      if (approve) {
        await jr.joinRequests.approve(guild_id, user_id);
        stored.outcome = 'APPROVED';
        console.log(`[reply] approved ${requestId}`);
      } else {
        await jr.joinRequests.reject(guild_id, user_id, rejectionReason);
        stored.outcome = 'REJECTED';
        stored.rejectionReason = rejectionReason;
        console.log(`[reply] rejected ${requestId}${rejectionReason ? ` (reason: ${rejectionReason})` : ''}`);
      }
      stored.outcomeAt = new Date().toISOString();
      stored.outcomeBy = msg.author.id;
      await saveRequest(requestId, stored);
      messageMap.delete(refId);

      await msg
        .reply({
          content: `${approve ? '✅ Approved' : '❌ Rejected'} — ${
            stored.applicant?.username ?? user_id
          }${rejectionReason ? `\n> 理由: ${rejectionReason}` : ''}`,
          allowedMentions: { parse: [], repliedUser: false },
        })
        .catch(() => {
          /* best-effort ack */
        });
    } catch (e) {
      console.error('[reply] action failed:', e);
      await msg
        .reply({
          content: `⚠️ Failed: ${(e as Error).message}`,
          allowedMentions: { parse: [], repliedUser: false },
        })
        .catch(() => {
          /* ignore */
        });
    }
  });

  await djs.login(TOKEN!);

  // ---- Startup diagnostic: check REST API access & pending requests ----
  try {
    const pending = await jr.joinRequests.fetch(GUILD_ID!, { status: 'SUBMITTED', limit: 5 });
    console.log(
      `[startup] REST check OK — ${pending.length} pending request(s) found via API`
    );
    for (const r of pending) {
      console.log(`  - request ${r.id} from user ${r.userId} (${r.status})`);
    }
  } catch (e) {
    console.error(`[startup] REST check FAILED — ${(e as Error).message}`);
    console.error(
      '[startup] The token may lack KICK_MEMBERS permission or join requests are not enabled on this guild.'
    );
  }

  const shutdown = () => {
    console.log('\n[shutdown] closing...');
    jr.destroy();
    djs.destroy();
    process.exit(0);
  };
  process.on('SIGINT', shutdown);
  process.on('SIGTERM', shutdown);
}

main().catch((err) => {
  console.error('[fatal]', err);
  process.exit(1);
});
