:::kiritan{locale=en}

# Sample App

A working example that combines `discord-join-requests` with
[`discord.js-selfbot-youtsuho-v13`](https://www.npmjs.com/package/discord.js-selfbot-youtsuho-v13)
to auto-manage Discord server join requests.

:::

:::kiritan{locale=ja}

# サンプルアプリ

`discord-join-requests` と
[`discord.js-selfbot-youtsuho-v13`](https://www.npmjs.com/package/discord.js-selfbot-youtsuho-v13)
を組み合わせた、実際に動作する参加申請自動管理サンプルです。

:::

::kiritan{switcher}

:::kiritan{locale=en}

## Architecture

| Concern | Library used |
|---|---|
| The Gateway connection (one session) and subscribing to the guild | `discord.js-selfbot-youtsuho-v13` |
| Turning `GUILD_JOIN_REQUEST_*` events into `JoinRequest` objects (`handleDispatch`) | `discord-join-requests` |
| Approving / rejecting requests (REST) | `discord-join-requests` |
| Posting messages, fetching channels/users, detecting replies | `discord.js-selfbot-youtsuho-v13` |

Only the selfbot connects to the Gateway. Its `raw` events are passed to `client.handleDispatch()`, so the account has one session. `discord-join-requests` only makes REST calls, and it sends the selfbot's client properties (`properties` option) so both libraries describe the same client.

## What it does

1. Listens for new join requests in a specific guild (`GUILD_ID`)
2. Saves the raw gateway payload to `app/requests/{REQUEST_ID}.json`
3. Posts a formatted notification (applicant info + Q&A) to `CHANNEL_ID`
4. When a moderator replies to the notification with `y` / `yes` → **approve**
5. When a moderator replies with `n` / `no` → **reject**

## Setup

```bash
# 1. Build the parent library first (the sample imports from file:..)
cd ..
npm install
npm run build

# 2. Install sample deps
cd app
npm install

# 3. Configure env vars and run
cp .env.example .env          # fill in TOKEN, GUILD_ID, CHANNEL_ID
npm start                     # builds + runs with .env
```

## Scripts

| Command | What it does | Env file |
|---|---|---|
| `npm run build` | Compile `index.ts` → `dist/index.mjs` (via tsdown) | — |
| `npm start` | Build + run | `.env` |
| `npm run dev` | Build + run | `.env.local` |
| `npm run typecheck` | Type-check only (no emit) | — |

`.env.local` is intended for local dev overrides and is git-ignored. Both files use the same keys as `.env.example`.

## Environment variables

| Name | Required | Description |
|---|---|---|
| `TOKEN` | ✅ | Discord **user** token (not a bot token) |
| `GUILD_ID` | ✅ | Server ID to monitor |
| `CHANNEL_ID` | ✅ | Channel ID to post notifications in |
| `MODERATOR_MEMBERS` | optional | Comma-separated **user** IDs allowed to approve/reject |
| `MODERATOR_ROLES` | optional | Comma-separated **role** IDs allowed to approve/reject |

> If both `MODERATOR_MEMBERS` and `MODERATOR_ROLES` are empty, anyone in the channel can approve/reject. Otherwise, access is granted when the reply author matches **either** list.

## File layout

```
app/
├── index.ts          # the sample
├── package.json      # sample-only deps (including discord.js-selfbot-youtsuho-v13)
├── tsconfig.json     # sample-only TS config
├── tsdown.config.ts  # build config
├── dist/             # build output (git-ignored)
├── .env.example      # env template
├── .env              # used by `npm start`   (git-ignored)
├── .env.local        # used by `npm run dev` (git-ignored)
└── requests/         # runtime data (git-ignored)
    └── {REQUEST_ID}.json
```

## Stored JSON format

Each `app/requests/{REQUEST_ID}.json` looks like:

```json
{
  "raw": {
    "id": "...",
    "guild_id": "...",
    "user_id": "...",
    "form_responses": [ ... ]
  },
  "applicant": {
    "id": "...",
    "username": "...",
    "global_name": "..."
  },
  "notificationMessageId": "...",
  "outcome": "APPROVED",
  "outcomeAt": "2026-04-17T12:34:56.000Z",
  "outcomeBy": "MODERATOR_USER_ID"
}
```

## Notes

- Selfbots violate Discord's Terms of Service — use at your own risk.
- State is persisted across restarts by scanning the JSON files at startup.
- If the notification message is deleted, the y/n reply flow stops working for that request. Fall back to calling `client.joinRequests.approve()` / `client.joinRequests.reject()` manually.
- The sample opens a single Gateway connection. Running a second session on the same token with a different client identity has been followed by Discord invalidating the token (see issue #8).

:::

:::kiritan{locale=ja}

## アーキテクチャ

| 役割 | 使用ライブラリ |
|---|---|
| Gatewayへの接続(1セッション)とサーバーの購読 | `discord.js-selfbot-youtsuho-v13` |
| `GUILD_JOIN_REQUEST_*` イベントを `JoinRequest` に変換(`handleDispatch`) | `discord-join-requests` |
| 承認・拒否（REST） | `discord-join-requests` |
| メッセージ投稿・チャンネル/ユーザー取得・リプライ検知 | `discord.js-selfbot-youtsuho-v13` |

Gatewayに接続するのはselfbotだけです。selfbotの `raw` イベントを `client.handleDispatch()` に渡すので、アカウントのセッションは1つになります。`discord-join-requests` はRESTだけを使い、selfbotと同じクライアント情報(`properties` オプション)を送るので、2つのライブラリが別のクライアントを名乗ることはありません。

## やること

1. 指定したサーバー（`GUILD_ID`）の新規参加申請をリアルタイム検知
2. 生データを `app/requests/{申請ID}.json` に保存
3. 指定チャンネル（`CHANNEL_ID`）に申請者情報・質問・回答を整形して通知
4. 管理者がその通知に `y` / `yes` でリプライ → **承認**
5. 管理者がその通知に `n` / `no` でリプライ → **拒否**

## セットアップ

```bash
# 1. 親ライブラリをビルド（サンプルは file:.. で親を参照）
cd ..
npm install
npm run build

# 2. サンプルの依存をインストール
cd app
npm install

# 3. 環境変数を設定して起動
cp .env.example .env          # TOKEN, GUILD_ID, CHANNEL_ID を設定
npm start                     # ビルド + .env で起動
```

## スクリプト

| コマンド | 内容 | 使う env ファイル |
|---|---|---|
| `npm run build` | `index.ts` → `dist/index.mjs` をビルド（tsdown） | — |
| `npm start` | ビルド + 起動 | `.env` |
| `npm run dev` | ビルド + 起動 | `.env.local` |
| `npm run typecheck` | 型チェックのみ（出力なし） | — |

`.env.local` はローカル開発用の上書き設定で、gitignore対象です。キーは `.env.example` と同じです。

## 環境変数

| 名前 | 必須 | 説明 |
|---|---|---|
| `TOKEN` | ✅ | Discordの**ユーザートークン**（Botトークンは不可） |
| `GUILD_ID` | ✅ | 監視するサーバーのID |
| `CHANNEL_ID` | ✅ | 通知を投稿するチャンネルのID |
| `MODERATOR_MEMBERS` | 任意 | 承認/拒否を実行できる**ユーザー**IDのカンマ区切り |
| `MODERATOR_ROLES` | 任意 | 承認/拒否を実行できる**ロール**IDのカンマ区切り |

> 両方とも空ならチャンネルを見られる全員が操作可能。どちらかが設定されていれば、**いずれか**に該当するメンバーのみ操作可能。

## ファイル構成

```
app/
├── index.ts          # サンプル本体
├── package.json      # サンプル専用依存（discord.js-selfbot-youtsuho-v13など）
├── tsconfig.json     # サンプル専用TS設定
├── tsdown.config.ts  # ビルド設定
├── dist/             # ビルド出力（gitignore対象）
├── .env.example      # 環境変数テンプレート
├── .env              # `npm start` 用    （gitignore対象）
├── .env.local        # `npm run dev` 用  （gitignore対象）
└── requests/         # ランタイムデータ（gitignore対象）
    └── {申請ID}.json
```

## 保存されるJSONの構造

`app/requests/{申請ID}.json` の中身:

```json
{
  "raw": {
    "id": "...",
    "guild_id": "...",
    "user_id": "...",
    "form_responses": [ ... ]
  },
  "applicant": {
    "id": "...",
    "username": "...",
    "global_name": "..."
  },
  "notificationMessageId": "...",
  "outcome": "APPROVED",
  "outcomeAt": "2026-04-17T12:34:56.000Z",
  "outcomeBy": "承認した管理者のユーザーID"
}
```

## 注意事項

- セルフボットはDiscordの利用規約に抵触します。自己責任でご利用ください。
- 再起動時はJSONファイルを読み込んで状態を復元します。
- 通知メッセージが削除されると、その申請は y/n リプライでは操作できなくなります(その場合は `client.joinRequests.approve()` / `client.joinRequests.reject()` を手動で呼んでください)。
- サンプルが開くGateway接続は1本です。同じトークンで名乗りの違うセッションをもう1つ開いたところ、Discordにトークンを無効化されたことがあります(issue #8)。

:::
