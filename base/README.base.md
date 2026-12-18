# discord-join-requests

:::kiritan{locale=en}

Unofficial Node.js library for automating Discord server join requests (Apply to Join) via self-bot.

> [!Warning]
>   
> This library uses Discord's private API and a user token (self-bot). Use at your own risk — account suspension may occur.

:::

:::kiritan{locale=ja}

Discordサーバーの参加申請（Apply to Join）をセルフボットで自動管理するための非公式Node.jsライブラリです。

> [!Warning]
>   
> このライブラリはDiscordの非公開APIとユーザートークン（セルフボット）を使用します。アカウント凍結のリスクがあるため、自己責任でご利用ください。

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

## Quick Start

```ts
import { JoinRequestsClient } from 'discord-join-requests';

const client = new JoinRequestsClient({ token: 'YOUR_USER_TOKEN' });

client.on('ready', () => {
  console.log('Connected to Discord Gateway');
});

client.on('joinRequest', async ({ guild_id, request }) => {
  console.log(`New request from user ${request.user_id}`);
  console.log('Answers:', request.form_responses);

  // Approve
  await client.approve(guild_id, request.user_id);

  // Or reject with an optional reason (max 160 chars)
  // await client.reject(guild_id, request.user_id, 'Does not meet requirements.');
});

client.on('error', (err) => console.error(err));

client.connect();
```

:::

:::kiritan{locale=ja}

## クイックスタート

```ts
import { JoinRequestsClient } from 'discord-join-requests';

const client = new JoinRequestsClient({ token: 'YOUR_USER_TOKEN' });

client.on('ready', () => {
  console.log('Discord Gatewayに接続しました');
});

client.on('joinRequest', async ({ guild_id, request }) => {
  console.log(`新しい申請: ユーザー ${request.user_id}`);
  console.log('回答:', request.form_responses);

  // 承認
  await client.approve(guild_id, request.user_id);

  // または拒否（理由は省略可・最大160文字）
  // await client.reject(guild_id, request.user_id, '条件を満たしていません。');
});

client.on('error', (err) => console.error(err));

client.connect();
```

:::

CommonJS:
```js
const { JoinRequestsClient } = require('discord-join-requests');
```

## API

### `new JoinRequestsClient(options)`

:::kiritan{locale=en}

| Option | Type | Description |
|---|---|---|
| `token` | `string` | Discord user token (not a bot token) |
| `apiVersion` | `9 \| 10` | REST API version (default: `9`) |
| `gatewayVersion` | `9 \| 10` | Gateway version (default: `9`) |

The official Discord client uses v9 for both REST and Gateway, so v9 stays the default. v10 has not been tested with user tokens yet. The two options are separate so you can switch only REST or only Gateway and tell which one fails.

:::

:::kiritan{locale=ja}

| オプション | 型 | 説明 |
|---|---|---|
| `token` | `string` | Discordのユーザートークン（Botトークンは不可） |
| `apiVersion` | `9 \| 10` | REST APIのバージョン(既定値: `9`) |
| `gatewayVersion` | `9 \| 10` | Gatewayのバージョン(既定値: `9`) |

公式のDiscordクライアントはRESTとGatewayの両方でv9を使っているため、既定値はv9のままにしています。ユーザートークンでのv10の動作はまだ検証していません。RESTとGatewayを別々に切り替えられるので、失敗したときにどちらが原因かを切り分けられます。

:::

---

:::kiritan{locale=en}

### Events

#### `client.on('ready', () => void)`
Fired when the WebSocket connection to the Gateway is established and identified.

#### `client.on('joinRequest', (payload) => void)`
Fired when a user submits a join request (`GUILD_JOIN_REQUEST_CREATE`).

**`payload`**

| Field | Type | Description |
|---|---|---|
| `guild_id` | `string` | Guild (server) ID |
| `status` | `"SUBMITTED"` | Always `SUBMITTED` for new requests |
| `request` | `JoinRequest` | Full request object (see below) |

#### `client.on('disconnect', (code, reason) => void)`
Fired when the WebSocket disconnects.

#### `client.on('error', (error) => void)`
Fired on WebSocket or connection errors.

:::

:::kiritan{locale=ja}

### イベント

#### `client.on('ready', () => void)`
WebSocket（Gateway）への接続・識別が完了したときに発火します。

#### `client.on('joinRequest', (payload) => void)`
ユーザーが参加申請を送信したとき（`GUILD_JOIN_REQUEST_CREATE`）に発火します。

**`payload` の構造**

| フィールド | 型 | 説明 |
|---|---|---|
| `guild_id` | `string` | サーバーID |
| `status` | `"SUBMITTED"` | 新規申請は常に `SUBMITTED` |
| `request` | `JoinRequest` | 申請の詳細（下記参照） |

#### `client.on('disconnect', (code, reason) => void)`
WebSocket接続が切断されたときに発火します。

#### `client.on('error', (error) => void)`
WebSocketまたは接続エラーが発生したときに発火します。

:::

---

:::kiritan{locale=en}

### Methods

#### `client.connect()`
Connect to the Discord Gateway and start listening for events.

#### `client.destroy()`
Disconnect from the Gateway and clean up all resources.

#### `client.approve(guildId, userId)`
Approve a user's join request.

:::

:::kiritan{locale=ja}

### メソッド

#### `client.connect()`
Discord Gatewayに接続し、イベントの受信を開始します。

#### `client.destroy()`
Gatewayから切断し、すべてのリソースを解放します。

#### `client.approve(guildId, userId)`
ユーザーの参加申請を承認します。

:::

```ts
await client.approve('GUILD_ID', 'USER_ID');
```

:::kiritan{locale=en}

#### `client.reject(guildId, userId, reason?)`
Reject a user's join request. `reason` is optional and must be ≤ 160 characters.

```ts
await client.reject('GUILD_ID', 'USER_ID', 'Does not meet requirements.');
```

#### `client.getJoinRequests(guildId, options?)`
Fetch a list of join requests for a guild.

```ts
const { guild_join_requests } = await client.getJoinRequests('GUILD_ID', {
  status: 'SUBMITTED', // 'SUBMITTED' | 'APPROVED' | 'REJECTED'
  limit: 100,          // 1–100, default 100
  before: 'SNOWFLAKE', // pagination
  after: 'SNOWFLAKE',  // pagination
});
```

#### `client.getMemberVerification(guildId)`
Fetch the join-request form questions for a guild.

:::

:::kiritan{locale=ja}

#### `client.reject(guildId, userId, reason?)`
ユーザーの参加申請を拒否します。`reason`（拒否理由）は省略可で最大160文字。

```ts
await client.reject('GUILD_ID', 'USER_ID', '条件を満たしていません。');
```

#### `client.getJoinRequests(guildId, options?)`
サーバーの参加申請一覧を取得します。

```ts
const { guild_join_requests } = await client.getJoinRequests('GUILD_ID', {
  status: 'SUBMITTED', // 'SUBMITTED' | 'APPROVED' | 'REJECTED'
  limit: 100,          // 1〜100、デフォルト100
  before: 'SNOWFLAKE', // ページネーション
  after: 'SNOWFLAKE',  // ページネーション
});
```

#### `client.getMemberVerification(guildId)`
サーバーの参加申請フォームの質問一覧を取得します。

:::

```ts
const form = await client.getMemberVerification('GUILD_ID');
console.log(form.form_fields);
```

---

:::kiritan{locale=en}

## Types

:::

:::kiritan{locale=ja}

## 型定義

:::

### `JoinRequest`

:::kiritan{locale=en}

| Field | Type | Description |
|---|---|---|
| `id` | `string` | Request ID |
| `user_id` | `string` | Applicant's user ID |
| `guild_id` | `string` | Guild ID |
| `created_at` | `string` | ISO 8601 timestamp |
| `status` | `JoinRequestStatus` | `SUBMITTED` / `APPROVED` / `REJECTED` |
| `rejection_reason` | `string?` | Rejection reason if rejected |
| `form_responses` | `FormResponse[]` | Applicant's answers to the form |
| `actioned_by_user` | `unknown?` | Who approved/rejected |
| `actioned_at` | `string?` | When actioned |

### `FormResponse`

| Field | Type | Description |
|---|---|---|
| `field_type` | `FormFieldType` | `TERMS` / `TEXT_INPUT` / `PARAGRAPH` / `MULTIPLE_CHOICE` |
| `label` | `string` | Question text |
| `response` | `string?` | Text answer |
| `values` | `string[]?` | Selected choices (for `MULTIPLE_CHOICE`) |
| `required` | `boolean` | Whether the field was required |

### `MemberVerification`

| Field | Type | Description |
|---|---|---|
| `version` | `string` | Form version timestamp |
| `form_fields` | `FormField[]` | Array of question definitions |
| `description` | `string?` | Server description shown on the form |

### `FormField`

| Field | Type | Description |
|---|---|---|
| `field_type` | `FormFieldType` | Question type |
| `label` | `string` | Question title |
| `choices` | `string[]?` | Available choices (for `MULTIPLE_CHOICE`) |
| `required` | `boolean` | Whether the field is required |
| `description` | `string?` | Question description |
| `placeholder` | `string?` | Placeholder text |

:::

:::kiritan{locale=ja}

| フィールド | 型 | 説明 |
|---|---|---|
| `id` | `string` | 申請ID |
| `user_id` | `string` | 申請者のユーザーID |
| `guild_id` | `string` | サーバーID |
| `created_at` | `string` | 申請日時（ISO 8601） |
| `status` | `JoinRequestStatus` | `SUBMITTED` / `APPROVED` / `REJECTED` |
| `rejection_reason` | `string?` | 拒否理由（拒否時のみ） |
| `form_responses` | `FormResponse[]` | 申請者のフォーム回答 |
| `actioned_by_user` | `unknown?` | 承認・拒否した管理者 |
| `actioned_at` | `string?` | 承認・拒否した日時 |

### `FormResponse`（フォームの回答）

| フィールド | 型 | 説明 |
|---|---|---|
| `field_type` | `FormFieldType` | `TERMS` / `TEXT_INPUT` / `PARAGRAPH` / `MULTIPLE_CHOICE` |
| `label` | `string` | 質問のタイトル |
| `response` | `string?` | テキスト回答 |
| `values` | `string[]?` | 選択した選択肢（`MULTIPLE_CHOICE` のみ） |
| `required` | `boolean` | 必須項目かどうか |

### `MemberVerification`（フォーム定義）

| フィールド | 型 | 説明 |
|---|---|---|
| `version` | `string` | フォームのバージョン（タイムスタンプ） |
| `form_fields` | `FormField[]` | 質問の一覧 |
| `description` | `string?` | フォームに表示されるサーバーの説明 |

### `FormField`（質問定義）

| フィールド | 型 | 説明 |
|---|---|---|
| `field_type` | `FormFieldType` | 質問の種類 |
| `label` | `string` | 質問のタイトル |
| `choices` | `string[]?` | 選択肢（`MULTIPLE_CHOICE` のみ） |
| `required` | `boolean` | 必須かどうか |
| `description` | `string?` | 質問の説明文 |
| `placeholder` | `string?` | プレースホルダーテキスト |

:::

---

:::kiritan{locale=en}

## Error Handling

```ts
try {
  await client.approve(guildId, userId);
} catch (err) {
  // err.message describes the cause:
  // "401 Unauthorized: Invalid or missing token."
  // "403 Forbidden: Missing KICK_MEMBERS permission in this guild."
  // "429 Too Many Requests: Rate limited. Retry after 1s."
  // "Unknown Guild Member Verification Form: join requests are not enabled on this server."
}
```

| Code | Meaning |
|---|---|
| `401` | Invalid or missing user token |
| `403` | Missing `KICK_MEMBERS` permission in the guild |
| `429` | Rate limited |
| `10068` | Join requests not enabled on this server |

## License

:::

:::kiritan{locale=ja}

## エラーハンドリング

```ts
try {
  await client.approve(guildId, userId);
} catch (err) {
  // err.message にエラーの原因が入ります:
  // "401 Unauthorized: Invalid or missing token."
  // "403 Forbidden: Missing KICK_MEMBERS permission in this guild."
  // "429 Too Many Requests: Rate limited. Retry after 1s."
  // "Unknown Guild Member Verification Form: join requests are not enabled on this server."
}
```

| コード | 意味 |
|---|---|
| `401` | トークンが無効または未設定 |
| `403` | そのサーバーで `KICK_MEMBERS` 権限がない |
| `429` | レートリミット（APIの呼び出し制限） |
| `10068` | そのサーバーで参加申請機能が有効になっていない |

## ライセンス

:::

MIT
