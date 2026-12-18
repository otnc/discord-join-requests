# discord-join-requests

Discordサーバーの参加申請(Apply to Join)をセルフボットで自動管理するための非公式Node.jsライブラリです。

> [!Warning]
>   
> このライブラリはDiscordの非公開APIとユーザートークン(セルフボット)を使用します。アカウント凍結のリスクがあるため、自己責任でご利用ください。

[English](README.md) | **日本語**

## インストール

```bash
npm install discord-join-requests
```

Node.js 22.19.0以降が必要です。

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

CommonJS:

```js
const { JoinRequestsClient } = require('discord-join-requests');
```

## API

### `new JoinRequestsClient(options?)`

| オプション | 型 | 説明 |
|---|---|---|
| `guilds` | `string[]` | 購読するサーバーのID。再接続のたびに購読し直す |
| `apiVersion` | `9 \| 10` | REST APIのバージョン(既定値: `9`) |
| `gatewayVersion` | `9 \| 10` | Gatewayのバージョン(既定値: `9`) |
| `restRetries` | `number` | RESTで429と5xxが返ったときのリトライ回数(既定値: `3`) |

公式のDiscordクライアントはRESTとGatewayの両方でv9を使っているため、既定値はv9のままにしています。ユーザートークンでのv10の動作はまだ検証していません。RESTとGatewayを別々に切り替えられるので、失敗したときにどちらが原因かを切り分けられます。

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

`client.rest` (または `new DiscordRestClient({ token })`) は、Discordのデータをsnake\_caseのまま返します。どのエンドポイントでも呼べます。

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

MIT
