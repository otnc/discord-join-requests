# discord-join-requests

:::kiritan{locale=en}

Unofficial Node.js library for automating Discord server join requests (Apply to Join) via self-bot.

> [!Warning]
>   
> This library uses Discord's private API and a user token (self-bot). Use at your own risk — account suspension may occur.

:::

:::kiritan{locale=ja}

Discordサーバーの参加申請(Apply to Join)をセルフボットで自動管理するための非公式Node.jsライブラリです。

> [!Warning]
>   
> このライブラリはDiscordの非公開APIとユーザートークン(セルフボット)を使用します。アカウント凍結のリスクがあるため、自己責任でご利用ください。

:::

::kiritan{switcher}

:::kiritan{locale=en}

## Installation

:::

:::kiritan{locale=ja}

## インストール

:::

```bash
npm install discord-join-requests
```

:::kiritan{locale=en}

Requires Node.js 22.19.0 or later.

:::

:::kiritan{locale=ja}

Node.js 22.19.0以降が必要です。

:::

:::kiritan{locale=en}

## Quick Start

```ts
import { JoinRequestsClient } from 'discord-join-requests';

const client = new JoinRequestsClient({ guilds: ['GUILD_ID'] });

client.on('ready', () => console.log(`Logged in as ${client.user?.username}`));

client.on('joinRequestCreate', async (request) => {
  console.log(`${request.user?.displayName ?? request.userId} applied`);
  for (const { label, answer } of request.responses) {
    console.log(`${label}: ${answer ?? '(no answer)'}`);
  }

  await request.approve();
  // or: await request.reject('Does not meet requirements.'); (max 160 characters)
});

client.on('error', console.error);

await client.login('YOUR_USER_TOKEN'); // defaults to process.env.DISCORD_TOKEN
```

The account needs the **Kick Members** permission in the server to receive join-request events and to approve or reject requests.

:::

:::kiritan{locale=ja}

## クイックスタート

```ts
import { JoinRequestsClient } from 'discord-join-requests';

const client = new JoinRequestsClient({ guilds: ['GUILD_ID'] });

client.on('ready', () => console.log(`${client.user?.username} でログインしました`));

client.on('joinRequestCreate', async (request) => {
  console.log(`${request.user?.displayName ?? request.userId} から申請がありました`);
  for (const { label, answer } of request.responses) {
    console.log(`${label}: ${answer ?? '(未回答)'}`);
  }

  await request.approve();
  // 拒否する場合: await request.reject('条件を満たしていません。'); (理由は160文字まで)
});

client.on('error', console.error);

await client.login('YOUR_USER_TOKEN'); // 省略すると process.env.DISCORD_TOKEN を使う
```

参加申請のイベントを受け取ったり、申請を承認・拒否したりするには、そのサーバーで **メンバーをキック** の権限が必要です。

:::

CommonJS:

```js
const { JoinRequestsClient } = require('discord-join-requests');
```

## API

### `new JoinRequestsClient(options?)`

:::kiritan{locale=en}

| Option | Type | Description |
|---|---|---|
| `guilds` | `string[]` | Server IDs to subscribe to. They are subscribed again after every reconnect |
| `apiVersion` | `9 \| 10` | REST API version (default: `9`) |
| `gatewayVersion` | `9 \| 10` | Gateway version (default: `9`) |
| `restRetries` | `number` | Retries for REST 429 and 5xx responses (default: `3`) |

The official Discord client uses v9 for both REST and Gateway, so v9 stays the default. v10 has not been tested with user tokens yet. The two version options are separate so you can switch only REST or only Gateway and tell which one fails.

:::

:::kiritan{locale=ja}

| オプション | 型 | 説明 |
|---|---|---|
| `guilds` | `string[]` | 購読するサーバーのID。再接続のたびに購読し直す |
| `apiVersion` | `9 \| 10` | REST APIのバージョン(既定値: `9`) |
| `gatewayVersion` | `9 \| 10` | Gatewayのバージョン(既定値: `9`) |
| `restRetries` | `number` | RESTで429と5xxが返ったときのリトライ回数(既定値: `3`) |

公式のDiscordクライアントはRESTとGatewayの両方でv9を使っているため、既定値はv9のままにしています。ユーザートークンでのv10の動作はまだ検証していません。RESTとGatewayを別々に切り替えられるので、失敗したときにどちらが原因かを切り分けられます。

:::

:::kiritan{locale=en}

### Client methods

| Method | Description |
|---|---|
| `login(token?)` | Sets the token and connects to the Gateway. Resolves when `ready` fires. Rejects with a `GatewayError` if Discord refuses the connection (e.g. invalid token) |
| `destroy()` | Closes the Gateway connection. REST calls keep working |
| `subscribe(guildId, channelId?)` | Subscribes to a server's events now and after every reconnect. Pass a text channel ID if events do not arrive without one |
| `isReady()` | Whether `ready` has fired and the client has not been destroyed |

`client.user` is the logged-in account and `client.readyAt` the time `ready` fired.

### Events

| Event | Arguments | When |
|---|---|---|
| `ready` | `client` | Connected and identified. Fires once per `login()` |
| `joinRequestCreate` | `JoinRequest` | A user submitted a join request |
| `joinRequestUpdate` | `JoinRequest` | A join request changed (approved, rejected, resubmitted, ...) |
| `joinRequestDelete` | `{ id, guildId, userId }` | A join request was withdrawn or removed |
| `disconnect` | `code, reason, willReconnect` | The Gateway connection closed |
| `resumed` | none | The connection came back and missed events were replayed |
| `raw` | `event, data` | Every Gateway dispatch, unparsed |
| `debug` | `message` | Connection details, useful for troubleshooting |
| `error` | `Error` | Connection errors, and rejected promises from async listeners |

The Gateway connection sends heartbeats, resumes the session after a drop instead of logging in again, and waits longer between each failed reconnect (up to 60 seconds). It stops for good on close codes that reconnecting cannot fix, such as 4004 for an invalid token.

### `client.joinRequests`

| Method | Returns | Description |
|---|---|---|
| `fetch(guildId, options?)` | `JoinRequest[]` | Join requests. Options: `status`, `limit` (1–100), `before`, `after` |
| `fetchForm(guildId)` | `VerificationForm` | The server's join-request form |
| `approve(guildId, userId)` | `JoinRequest` | Approves a user's request |
| `reject(guildId, userId, reason?)` | `JoinRequest` | Rejects a user's request. `reason` is shown to the applicant (max 160 characters) |

```ts
const pending = await client.joinRequests.fetch('GUILD_ID', { status: 'SUBMITTED' });
const form = await client.joinRequests.fetchForm('GUILD_ID');
console.log(form.fields.map((field) => field.label));
```

:::

:::kiritan{locale=ja}

### クライアントのメソッド

| メソッド | 説明 |
|---|---|
| `login(token?)` | トークンを設定してGatewayに接続する。`ready` が発火すると完了する。トークンが無効などでDiscordが接続を拒否したら `GatewayError` で失敗する |
| `destroy()` | Gatewayから切断する。RESTはそのまま使える |
| `subscribe(guildId, channelId?)` | サーバーのイベントを購読する。再接続したときも購読し直す。チャンネルを指定しないとイベントが届かない場合はテキストチャンネルのIDを渡す |
| `isReady()` | `ready` が発火していて、`destroy()` されていないかどうか |

`client.user` はログインしているアカウント、`client.readyAt` は `ready` が発火した日時です。

### イベント

| イベント | 引数 | 発火するとき |
|---|---|---|
| `ready` | `client` | 接続と認証が完了したとき。`login()` 1回につき1度だけ |
| `joinRequestCreate` | `JoinRequest` | ユーザーが参加申請を送信したとき |
| `joinRequestUpdate` | `JoinRequest` | 申請が承認・拒否・再送信などで変わったとき |
| `joinRequestDelete` | `{ id, guildId, userId }` | 申請が取り下げられた、または削除されたとき |
| `disconnect` | `code, reason, willReconnect` | Gatewayの接続が切れたとき |
| `resumed` | なし | 接続が戻り、切れていた間のイベントを受け取り直したとき |
| `raw` | `event, data` | Gatewayから届いたすべてのイベント(加工なし) |
| `debug` | `message` | 接続の詳細。問題を調べるときに使う |
| `error` | `Error` | 接続のエラーと、asyncのリスナーでrejectされたPromise |

Gatewayの接続はハートビートを送り続け、切れたときはログインし直さずにセッションを再開(RESUME)します。再接続に失敗するたびに待ち時間を延ばし、最大60秒まで待ちます。トークンが無効なときの4004のように、再接続しても直らないclose codeを受け取ったら再接続をやめます。

### `client.joinRequests`

| メソッド | 戻り値 | 説明 |
|---|---|---|
| `fetch(guildId, options?)` | `JoinRequest[]` | 参加申請の一覧。オプションは `status`、`limit` (1〜100)、`before`、`after` |
| `fetchForm(guildId)` | `VerificationForm` | サーバーの参加申請フォーム |
| `approve(guildId, userId)` | `JoinRequest` | ユーザーの申請を承認する |
| `reject(guildId, userId, reason?)` | `JoinRequest` | ユーザーの申請を拒否する。`reason` は申請者に表示される(160文字まで) |

```ts
const pending = await client.joinRequests.fetch('GUILD_ID', { status: 'SUBMITTED' });
const form = await client.joinRequests.fetchForm('GUILD_ID');
console.log(form.fields.map((field) => field.label));
```

:::

:::kiritan{locale=en}

## Structures

Every structure keeps Discord's data as `raw`, and `toJSON()` returns it.

### `JoinRequest`

| Property | Type | Description |
|---|---|---|
| `id` | `string` | Request ID |
| `guildId` | `string` | Server ID |
| `userId` | `string` | Applicant's user ID |
| `user` | `User \| null` | Applicant, when Discord includes it |
| `status` | `JoinRequestStatus` | `STARTED` / `SUBMITTED` / `APPROVED` / `REJECTED` |
| `pending` | `boolean` | `status` is `SUBMITTED` |
| `createdAt` | `Date` | When the request was created |
| `actionedAt` | `Date \| null` | When it was approved or rejected |
| `actionedBy` | `User \| null` | Who approved or rejected it |
| `rejectionReason` | `string \| null` | Reason given on rejection |
| `responses` | `FormResponse[]` | Answers to the form |

Methods: `approve()`, `reject(reason?)`.

### `FormResponse` / `FormField`

`FormField` is a question of the form and `FormResponse` adds the applicant's answer.

| Property | Type | Description |
|---|---|---|
| `type` | `FormFieldType` | `TERMS` / `TEXT_INPUT` / `PARAGRAPH` / `MULTIPLE_CHOICE` |
| `label` | `string` | Question |
| `required` | `boolean` | Whether an answer is required |
| `description` | `string \| null` | Question description |
| `placeholder` | `string \| null` | Placeholder text |
| `choices` | `string[]` | Options of a `MULTIPLE_CHOICE` question |
| `answer` | `string \| null` | `FormResponse` only. The typed text, or the chosen option for `MULTIPLE_CHOICE`. `null` for `TERMS` and unanswered questions |

### `User`

`id`, `username`, `globalName`, `avatar`, `bot`, `displayName` (global name or username), `avatarURL(size?)`. In a template string it becomes a mention (`<@id>`).

### `VerificationForm`

`guildId`, `version`, `description`, `fields` (`FormField[]`).

### Constants

`JoinRequestStatus` and `FormFieldType` hold the string values, e.g. `JoinRequestStatus.Submitted === 'SUBMITTED'`.

## Error Handling

| Error | When |
|---|---|
| `DiscordAPIError` | Discord returned a non-2xx status. Has `status`, `code` (Discord's JSON error code), `method`, `path`, `body` |
| `RateLimitError` | Still rate limited (429) after the retries. Extends `DiscordAPIError` and adds `retryAfter` (seconds) and `global` |
| `GatewayError` | The Gateway closed with a code reconnecting cannot fix. `login()` rejects with it before `ready`; after `ready` it is emitted as `error`. Has `closeCode` |
| `RangeError` | `reject()` was given a reason longer than 160 characters. Nothing is sent |

```ts
import { DiscordAPIError, DiscordErrorCode } from 'discord-join-requests';

try {
  await client.joinRequests.fetch('GUILD_ID');
} catch (error) {
  if (error instanceof DiscordAPIError) {
    if (error.code === DiscordErrorCode.UnknownGuildMemberVerificationForm) {
      // join requests are not enabled on this server
    } else if (error.status === 403) {
      // the account lacks Kick Members in this server
    }
  }
}
```

| Status / code | Meaning |
|---|---|
| `401` | Invalid or missing user token |
| `403` | Missing Kick Members permission in the server |
| `429` | Rate limited |
| `10068` | Join requests are not enabled on this server |

## Low-level REST

`client.rest` (or `new DiscordRestClient({ token })`) returns Discord's raw snake_case data and can call any endpoint:

```ts
const { guild_join_requests } = await client.rest.getJoinRequests('GUILD_ID', { status: 'SUBMITTED' });
const me = await client.rest.request('GET', '/users/@me');
```

## Upgrading from 0.0.x

| 0.0.x | 0.1.0 |
|---|---|
| `new JoinRequestsClient({ token })` + `connect()` | `new JoinRequestsClient()` + `await login(token)` |
| `subscribeGuild()` inside `ready` | `guilds` option or `subscribe()`, re-sent after reconnects |
| `joinRequest` event with `{ guild_id, status, request }` | `joinRequestCreate` event with a `JoinRequest` |
| `dispatch` event | `raw` event |
| `client.approve(guildId, userId)` | `request.approve()` or `client.joinRequests.approve(guildId, userId)` |
| `client.reject(guildId, userId, reason)` | `request.reject(reason)` or `client.joinRequests.reject(...)` |
| `client.getJoinRequests()` | `client.joinRequests.fetch()` (returns `JoinRequest[]`) |
| `client.getMemberVerification()` | `client.joinRequests.fetchForm()` |
| `request.form_responses[i].response` (index for choices) | `request.responses[i].answer` (resolved text) |
| `rest.getUser()`, `rest.sendMessage()` | Removed; use `rest.request()` |
| Errors were plain `Error` | `DiscordAPIError`, `RateLimitError`, `GatewayError` |

## License

:::

:::kiritan{locale=ja}

## 構造体

どの構造体も、Discordから受け取ったデータを `raw` に持ち、`toJSON()` でそれを返します。

### `JoinRequest`

| プロパティ | 型 | 説明 |
|---|---|---|
| `id` | `string` | 申請ID |
| `guildId` | `string` | サーバーID |
| `userId` | `string` | 申請者のユーザーID |
| `user` | `User \| null` | 申請者。Discordが含めて送ったときだけ入る |
| `status` | `JoinRequestStatus` | `STARTED` / `SUBMITTED` / `APPROVED` / `REJECTED` |
| `pending` | `boolean` | `status` が `SUBMITTED` かどうか |
| `createdAt` | `Date` | 申請の作成日時 |
| `actionedAt` | `Date \| null` | 承認・拒否された日時 |
| `actionedBy` | `User \| null` | 承認・拒否したユーザー |
| `rejectionReason` | `string \| null` | 拒否の理由 |
| `responses` | `FormResponse[]` | フォームへの回答 |

メソッドは `approve()` と `reject(reason?)` です。

### `FormResponse` / `FormField`

`FormField` はフォームの質問で、`FormResponse` はそれに申請者の回答を加えたものです。

| プロパティ | 型 | 説明 |
|---|---|---|
| `type` | `FormFieldType` | `TERMS` / `TEXT_INPUT` / `PARAGRAPH` / `MULTIPLE_CHOICE` |
| `label` | `string` | 質問文 |
| `required` | `boolean` | 回答が必須かどうか |
| `description` | `string \| null` | 質問の説明 |
| `placeholder` | `string \| null` | プレースホルダー |
| `choices` | `string[]` | `MULTIPLE_CHOICE` の選択肢 |
| `answer` | `string \| null` | `FormResponse` だけにある。入力されたテキスト、または `MULTIPLE_CHOICE` で選ばれた選択肢。`TERMS` と未回答の質問では `null` |

### `User`

`id`、`username`、`globalName`、`avatar`、`bot`、`displayName` (表示名、なければユーザー名)、`avatarURL(size?)` があります。テンプレート文字列に入れるとメンション (`<@id>`) になります。

### `VerificationForm`

`guildId`、`version`、`description`、`fields` (`FormField[]`) があります。

### 定数

`JoinRequestStatus` と `FormFieldType` に文字列の値をまとめています。たとえば `JoinRequestStatus.Submitted === 'SUBMITTED'` です。

## エラーハンドリング

| エラー | 投げられるとき |
|---|---|
| `DiscordAPIError` | Discordが2xx以外のステータスを返したとき。`status`、`code` (DiscordのJSONエラーコード)、`method`、`path`、`body` を持つ |
| `RateLimitError` | リトライしても429が返ったとき。`DiscordAPIError` を継承し、`retryAfter` (秒) と `global` を持つ |
| `GatewayError` | 再接続しても直らないclose codeでGatewayが切れたとき。`ready` の前なら `login()` がこのエラーで失敗し、`ready` の後なら `error` イベントで届く。`closeCode` を持つ |
| `RangeError` | `reject()` に160文字を超える理由を渡したとき。リクエストは送らない |

```ts
import { DiscordAPIError, DiscordErrorCode } from 'discord-join-requests';

try {
  await client.joinRequests.fetch('GUILD_ID');
} catch (error) {
  if (error instanceof DiscordAPIError) {
    if (error.code === DiscordErrorCode.UnknownGuildMemberVerificationForm) {
      // このサーバーでは参加申請が有効になっていない
    } else if (error.status === 403) {
      // このサーバーでメンバーをキックの権限がない
    }
  }
}
```

| ステータス / コード | 意味 |
|---|---|
| `401` | トークンが無効、または設定されていない |
| `403` | そのサーバーでメンバーをキックの権限がない |
| `429` | レートリミットに達した |
| `10068` | そのサーバーで参加申請が有効になっていない |

## 低レベルのREST

`client.rest` (または `new DiscordRestClient({ token })`) は、Discordのデータをsnake_caseのまま返します。どのエンドポイントでも呼べます。

```ts
const { guild_join_requests } = await client.rest.getJoinRequests('GUILD_ID', { status: 'SUBMITTED' });
const me = await client.rest.request('GET', '/users/@me');
```

## 0.0.xからの移行

| 0.0.x | 0.1.0 |
|---|---|
| `new JoinRequestsClient({ token })` と `connect()` | `new JoinRequestsClient()` と `await login(token)` |
| `ready` の中で `subscribeGuild()` | `guilds` オプションか `subscribe()`。再接続後も購読し直す |
| `joinRequest` イベントで `{ guild_id, status, request }` | `joinRequestCreate` イベントで `JoinRequest` |
| `dispatch` イベント | `raw` イベント |
| `client.approve(guildId, userId)` | `request.approve()` か `client.joinRequests.approve(guildId, userId)` |
| `client.reject(guildId, userId, reason)` | `request.reject(reason)` か `client.joinRequests.reject(...)` |
| `client.getJoinRequests()` | `client.joinRequests.fetch()` (`JoinRequest[]` を返す) |
| `client.getMemberVerification()` | `client.joinRequests.fetchForm()` |
| `request.form_responses[i].response` (選択式はindex) | `request.responses[i].answer` (文字列に解決済み) |
| `rest.getUser()`、`rest.sendMessage()` | 削除。`rest.request()` を使う |
| エラーはただの `Error` | `DiscordAPIError`、`RateLimitError`、`GatewayError` |

## ライセンス

:::

MIT
