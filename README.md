# NICOMusicPlayer

判決にこの歌枠アーカイブと歌ってみたを、1曲単位で検索・連続再生できるウェブサイト。仕様は [docs/仕様書.md](docs/仕様書.md)。

## 構成

```
apps/
  api/        Hono（Cloudflare Workers）+ D1 + Drizzle。migrations/、seed/
  web/        Nuxt 4（cloudflare_module）+ Pinia。プレイヤー・公開画面・管理画面
packages/
  shared/     Zod スキーマ、型、定数、時刻の変換、検索語の正規化
              （ブラウザからは Zod を含まない `@nico/shared/client` を使う）
```

## ローカル開発

Node.js 22.21 以上を推奨（Nuxt 4.7 の要件）。pnpm は `npx pnpm@10` でも動きます。

```sh
pnpm install
cp apps/api/.dev.vars.example apps/api/.dev.vars   # 必要に応じて YOUTUBE_API_KEY などを設定
pnpm db:migrate:local                              # ローカル D1 にテーブルを作成
pnpm db:seed:local                                 # docs/歌.md の初期データを投入（任意）
pnpm dev:api                                       # http://localhost:8787
pnpm dev:web                                       # http://localhost:3000（/api は 8787 へ転送）
```

- 管理画面は http://localhost:3000/admin 。ローカルでは `.dev.vars` の `ADMIN_DEV_BYPASS=true` で Access の検証を省略します（localhost へのリクエストに限る）。
- seed の動画タイトル・長さ・チャンネルは仮の値です。`YOUTUBE_API_KEY` を設定し、管理画面の「公開状態を今すぐチェック」を押すと YouTube から取得し直します。
- Google ログインを試すには `GOOGLE_CLIENT_ID` / `GOOGLE_CLIENT_SECRET` を設定し、OAuth クライアントのリダイレクト URI に `http://localhost:3000/api/auth/google/callback` を登録します。

### テスト・型チェック

```sh
pnpm test        # shared（正規化・時刻）/ api（Workers ランタイム上の統合テスト）/ web（プレイヤーのストア）
pnpm typecheck
```

## 初回デプロイ

1. `wrangler d1 create nico-music-player` で DB を作り、`apps/api/wrangler.toml` の `database_id` を置き換える
2. `pnpm --filter @nico/api db:migrate:remote`
3. API のシークレット: `wrangler secret put GOOGLE_CLIENT_ID`（同様に `GOOGLE_CLIENT_SECRET`、`YOUTUBE_API_KEY`、`ACCESS_TEAM_DOMAIN`、`ACCESS_AUD`）
4. ドメインは `music.nico.fans`（設定済み）。`nico.fans` のゾーンが同じ Cloudflare アカウントにあること。Web は Custom Domain、API は Route `music.nico.fans/api/*`。`music` の DNS レコードは Web の deploy 時に自動作成されるので、既存の同名レコードがあれば先に削除する
5. `pnpm --filter @nico/api run deploy` → `pnpm --filter @nico/web run deploy`（`run` が必要。付けないと pnpm 組み込みの `pnpm deploy` が動く）（Web は Service Binding `API` で API を呼ぶ）
6. Cloudflare Access のアプリケーションで `music.nico.fans/admin*` と `music.nico.fans/api/admin*` を保護し、その AUD を `ACCESS_AUD` に設定する
7. Google OAuth クライアントの承認済みリダイレクト URI に `https://music.nico.fans/api/auth/google/callback`、承認済み JavaScript 生成元に `https://music.nico.fans` を登録する
8. Web の環境変数: `NUXT_PUBLIC_SITE_URL`（`wrangler.toml` で `https://music.nico.fans` に設定済み）、任意で `NUXT_PUBLIC_CF_BEACON_TOKEN`（Web Analytics）

本番の `.dev.vars` 相当には `ADMIN_DEV_BYPASS` を**設定しないこと**。

## 更新のデプロイ

コードを変更したあと本番に反映する手順。順番は **DB → API → Web**（Web は Service Binding で API を呼ぶため、API を先に新しくする）。

1. **テストと型チェック**

   ```sh
   pnpm test
   pnpm typecheck
   ```

2. **DB スキーマを変えた場合のみ**: マイグレーションを作成して本番 D1 に適用する

   ```sh
   pnpm db:generate                                        # apps/api/migrations/ に SQL が追加される。中身を確認する
   pnpm --filter @nico/api exec wrangler d1 migrations list DB --remote   # 未適用のマイグレーションを確認
   pnpm --filter @nico/api db:migrate:remote
   ```

   - DB は API より先に更新されるため、デプロイ中は**古い API が新しいスキーマで動く**時間がある。列の削除・名前変更は避け、追加（NULL 許容かデフォルト値付き）にとどめる。列を削除するときは、先に API を「その列を使わない」版にしてデプロイし、次の更新で削除する
   - マイグレーションは Workers のロールバックでは戻らない。必要なら D1 Time Travel で戻す（`apps/api` で `wrangler d1 time-travel restore nico-music-player --timestamp=<適用前の時刻>`）

3. **シークレットや環境変数を追加した場合のみ**: 先に本番へ設定する

   ```sh
   pnpm --filter @nico/api exec wrangler secret put <NAME>
   ```

   `wrangler.toml` の `[vars]` に書いたものはデプロイ時に反映されるので、この手順は不要。

4. **デプロイ**: 変更したアプリだけでよい。`packages/shared` を変えた場合は両方デプロイする

   ```sh
   pnpm --filter @nico/api run deploy
   pnpm --filter @nico/web run deploy    # nuxt build → wrangler deploy
   ```

   `run` を省略すると pnpm 組み込みの `pnpm deploy` が動くので注意。

5. **動作確認**: https://music.nico.fans で再生・検索・管理画面を確認する。エラーが出る場合はログを見る

   ```sh
   pnpm --filter @nico/api exec wrangler tail
   pnpm --filter @nico/web exec wrangler tail
   ```

### 問題があったときの切り戻し

Workers は直前のバージョンに戻せる（DB は戻らないので、2 の注意を参照）。

```sh
pnpm --filter @nico/web exec wrangler rollback
pnpm --filter @nico/api exec wrangler rollback
```

### Windows での注意

- pnpm が入っていない場合は `npx -y pnpm@10 ...` で代用できる
- シェルのカレントディレクトリが `apps/web/.output` の中にあると、`nuxt build` が EBUSY で失敗する

## 仕様書からの補足・判断

- **追加した API**: `GET /api/videos`（トップ・歌唱者ページの動画一覧）、`GET /api/sitemap`、`GET /api/admin`（ログイン確認）、`POST /api/admin/videos/check`（公開状態チェックの手動実行）、`PATCH /api/admin/videos/:id` の `refresh`（YouTube から再取得）
- **複数指定のクエリ**は `singer=a&singer=b` のように同じキーを繰り返す（`singer[]` 表記の実装）。複数指定は「いずれかを含む」
- **追加した列**: `videos.search_text`（動画タイトルの検索用）、`songs.sort_key`（曲名順）、`performances.is_collab`（仕様書 8 章の任意の列）
- **セトリの保存**は全件置き換えだが、既存の歌唱は ID を保って更新する（削除・再作成するとプレイリストからの参照が消えるため）。D1 の batch 1 回・7 文で完結させ、無料プランのクエリ数上限に収める
- **公開状態チェック**はタイトル・サムネイル・長さも更新する。無料プランのサブリクエスト上限（50）を考慮し、1 回の実行で確認するのは最終確認が古い順に最大 2,000 本
- **キュー**の各項目は `{ key, performance }`（同じ歌唱を複数回入れられるようにするため）
- テスト用パッケージは `@cloudflare/vitest-pool-workers` が `@cloudflare/vitest-plugin` に改名されていたため後者を使用
- seed の原曲アーティスト名は一般に知られている情報で入れたもので、確認が必要。G4L・グリズリーに襲われたら♡・ガチャガチャきゅ～と・ふぃぎゅ@メイトは空欄。コラボ相手のスラッグ（munya / rei / mea）は仮
