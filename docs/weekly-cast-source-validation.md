# 劇団四季キャスト取得の接続・解析検証

## Codex Cloud の接続

2026年12月10日に公式一覧と robots.txt を通常の経路で確認した。両方とも Cloud のプロキシが CONNECT に 403 を返し、curl は終了コード 56、接続先のステータスは 000 だった。HTTPS トンネルを確立できていないため、劇団四季側の HTTP ステータスは未観測。利用者が ChatGPT の Web 検索で確認した週間10公演は、この Cloud 実行環境からの到達性とは別の観測結果。保存された公式の一覧でも10件を照合した。

トンネル確立後の HTTP 403 は接続先へのリクエストに対する応答として記録する。サイト本体・公式 CDN・接続元のサービスなどのどこが返したかは、その応答のヘッダーと実行環境のログを照合する。

```sh
curl -sS --max-time 15 -o /dev/null \
  -w 'proxy_connect=%{http_connect} site_http=%{http_code}\n' \
  https://www.shiki.jp/robots.txt
```

- **設定場所**は ChatGPT の **Settings → Codex Cloud → Environments**。対象環境の編集権限を持つ利用者が **Agent internet access** を確認し、制限付きの許可ホストに `www.shiki.jp` を追加する。現環境にある Supabase ホストとパッケージ取得用プリセットを残す。ドメイン欄には URL やパスを入れない。
- セッションからの変更申請は、公開済みの環境設定が当該ホストを許可していないため拒否された。今回のような場合は、元の環境設定を編集・公開して、更新された設定でタスクを起動する。編集が表示されなければ環境の管理者に依頼する。
- 反映は環境ステータスの `observations_current: true`、`network_policy.state: enforced` と許可一覧で確認したうえで、同じ経路から新規接続で確認する。別ホストへのリダイレクトがあれば、転送先の用途と許可を確認するまで停止する。

[Codex Cloud のインターネット設定](https://developers.openai.com/codex/cloud/internet-access)

## 公式の利用条件と robots.txt

1. [劇団四季公式サイト](https://www.shiki.jp/) と [キャスト一覧](https://www.shiki.jp/cast/) のフッターや掲載注記から「サイトの利用について」「利用規約」「著作権」等の正式なリンクをたどる。確認日・正式 URL・対象条項を記録し、自動取得、個人用の継続保存、掲載文・画像を除いた配役情報の表示、想定頻度を確認する。適用範囲から判断できなければ、公式窓口に確認してから定期実行を有効にする。
2. [robots.txt](https://www.shiki.jp/robots.txt) を通常のブラウザーで開き、HTTP ステータスと本文を確認する。取得用の User-Agent は `TheatreNotesCast/1.0`。該当グループまたは `User-agent: *` の `Allow`／`Disallow` を、一覧と実際の各詳細 URL に対して確認する。`Crawl-delay` があれば守る。robots.txt が示す取得ルールと、利用条件による保存・表示の可否は両方確認する。
3. HTTP 403・429、意図しないリダイレクト、認証やチャレンジ画面、robots.txt の読取不能または対象パスの拒否で試験を止める。HTTP 200 の場合も期待する本文かを別途確認する。プロキシ・接続経路・User-Agent を変更して拒否を回避しない。

共有された robots.txt には Googlebot-Image の画像2パスに対する拒否規則があり、キャストの対象パスに対する拒否規則は見当たらない。公式の保存 HTML には無断転載・使用を禁じるフッターがある。以下は利用者が共有した公式文書の調査結果に基づく。今回、Cloud からは3文書とも CONNECT が拒否され、本文の直接確認には至っていない。

- **公式サイトの表示の適用範囲**　劇団四季のページには、個人・非営利を含む無断の複製・転用等を禁止する表示がある。公開キャストの事実情報だけを本人用に継続記録する場合や、自動取得そのものについての個別規定は、共有された調査で確認できていない。自動取得の頻度、保存範囲・期間、閲覧範囲を示した上で、その利用に表示が適用されるかを確認する。明示的な許諾は取得していない。 [劇団四季「著作権について」](https://www.shiki.jp/siteinfo/guide/writing.html)
- **データの著作物性**　俳優名、役名、公演名、出演日のような事実を扱う。公式ページの紹介文・画像・デザインと HTML 本体は保存対象から外し、独自の画面・データ項目で管理する。事実の利用と、創作性のある編集・データベースの構成の利用は区別する。公開一覧を長期間・広範囲に取得する場合は、個々の事実に加えて、素材の選択や体系的な構成を再現する利用になっていないかも確認する。 [文化庁の解説](https://www.bunka.go.jp/seisaku/chosakuken/seidokaisetsu/chosakukensha_fumei/) · [著作権法 第12条・第12条の2](https://laws.e-gov.go.jp/law/345AC0000000048)
- **運用元・頻度・停止条件**　共同利用や第三者への配布を想定せず、本人のアカウントで閲覧する。予定の毎日2回と月曜2回の追加実行では週16回、週間10件・前日一覧1件なら robots.txt と一覧を含めて最大208リクエスト相当になる。これは予定回数の試算で、必要最小限かは掲載更新の頻度に照らして確認する。通常の通信経路で運用元ごとに規則と HTTP 応答を確認し、拒否・レート制限・チャレンジ画面が出たら停止する。 [robots.txt](https://www.shiki.jp/robots.txt)

保存 HTML による本人用の検証は公式ホストへの実通信を伴わない。定期取得は保留する。

## GitHub Actions と Vercel の通常接続試験

取得と保存が利用条件上可能と確認した後、実行元ごとに同じ取得クライアントで `robots.txt → 一覧 → ブラウザーで確認した詳細1件` を順に最大1回ずつ検証する。robots.txt の待ち間隔を守り、リダイレクト追従・自動再試行・DB接続は行わない。診断出力はステージ・HTTP ステータス・Content-Type・エラー種別。診断用の `SHIKI_CAST_PROBE_APPROVED` と、本番取得用の `SHIKI_CAST_SOURCE_REVIEWED` は別の設定。

| 実行元 | 確認方法 |
| --- | --- |
| GitHub Actions | リポジトリの Actions 変数に診断用の承認フラグと `SHIKI_CAST_PROBE_DETAIL_URL` を設定し、検証専用の `diagnostics/weekly-cast-http` ブランチに対象コードを push する。専用ワークフローが運用と同じ `ubuntu-latest`・Node 24 で実行する。取得用シークレットは使わない。結果はその実行ログで確認する。 |
| Vercel | 実行予定の Node.js ランタイム・リージョンに合わせ、Vercel Deployment Protection が有効な専用 Preview で一時的なサーバー側の POST を1回実行する。ビルド時の通信やブラウザーからの通信の結果では、Vercel Function の外向き通信を確認できない。診断変数は当該ブランチの Preview のみに設定し、応答・Function Logs で HTTP 結果とリージョンを確認する。 |

Vercel 用の一時ハンドラー例を専用プレビューブランチの `app/api/weekly-cast-http-check/route.ts` に置く。デプロイ保護と Preview スコープを確認してから使用する。試験後はルートと診断変数を取り除く。

```ts
import { probeCastHttp } from "@/lib/weekly-cast/probe";

export const runtime = "nodejs";
export const maxDuration = 90;

export async function POST() {
  const detail = process.env.SHIKI_CAST_PROBE_DETAIL_URL;
  if (
    process.env.VERCEL_ENV !== "preview" ||
    process.env.SHIKI_CAST_PROBE_APPROVED !== "true" ||
    !detail
  ) {
    return new Response(null, { status: 404 });
  }
  const result = await probeCastHttp(detail);
  return Response.json(result, { status: result.ok ? 200 : 502 });
}
```

GitHub Actions の通常のホストランナーと Vercel Functions は外向き通信を実行できる。今回の公式ホストに対する結果は両方とも未測定。診断で取得できても正常な掲載本文かは照合し、接続拒否が出た場合はその実行元からの取得を止める。

[GitHub ホストランナーのネットワーク仕様](https://docs.github.com/en/actions/reference/runners/github-hosted-runners#communication-requirements-for-github-hosted-runners) · [Vercel Functions の仕様](https://vercel.com/docs/functions/limitations) · [Vercel のシステム環境変数](https://vercel.com/docs/environment-variables/system-environment-variables) · [Vercel Deployment Protection](https://vercel.com/docs/deployment-protection)

## 保存した公式 HTML の解析試験

1. 対象週・確認時刻（JST）と公式 URL をメモする。Chrome または Edge の開発者ツールの **Network** で通常のページ遷移を記録し、`document` リクエストの **Response** を **Copy response** で取得して UTF-8 の `.html` に保存する。週間一覧を1件、週間詳細を掲載公演ごとに1件、全公演を含む前日ページを1件保存する。Chrome の「ページのソースを表示」をそのまま保存した HTML にも対応する。JavaScript で後から表示される場合は、それを識別するために元の HTML と配役表示後の DOM の両方を用意する。スクリーンショットは目視照合用に使える。
2. 保存 HTML と `manifest.json` を同じ非公開フォルダーに置く。確認した公演数を `weeklyCount` に、公演ごとの URL・情報種別・掲載期間・作品名・出演者区分別の人数と代表行を `details` に入れる。代表行は役名・俳優名・原表記と、明示されている日付と昼夜を目視から入力する。昼夜不明の時は `session: null`、日程不明なら `slots: []` とする。公式 HTML、認証 Cookie やネットワークログは公開リポジトリに入れない。
3. 下のコマンドを実行する。運用コードと同じ `discover`、`parseCastPage` を利用し、実通信と保存を行わずに、一覧件数、週間詳細の網羅、前日詳細の種別、掲載期間、区分別件数と代表配役を照合する。一部しか入手できていない場合も、指定ファイルを解析し、残りを未照合として報告する。

```sh
node scripts/weekly-cast-verify-html.mts /path/to/private-fixtures/manifest.json
```

週間詳細1ファイル分の `details` 要素の入力例。値は架空。2026年12月7〜13日の一覧で目視した10公演を検証する場合は `weeklyCount` を10にして、全10公演と前日ページに掲載された各公演を `details` に入れる。前日ページの各要素は同じ `url` と `file` を指定し、作品名または `performance` で公演を特定する。実行時の取得対象数は公式一覧から判定する。

```json
{
  "index": "index.html",
  "weeklyCount": 1,
  "details": [
    {
      "kind": "weekly",
      "url": "https://www.shiki.jp/cast/weekly/1234_5678",
      "file": "weekly-example.html",
      "starts": "2026-12-07",
      "ends": "2026-12-13",
      "work": "検証用作品",
      "categoryCounts": { "主要キャスト": 1 },
      "samples": [
        {
          "category": "主要キャスト",
          "role": "見本役",
          "actor": "見本俳優",
          "raw": "7日昼",
          "slots": [{ "date": "2026-12-07", "session": "昼" }]
        }
      ]
    }
  ]
}
```

前日詳細は `kind: "actual"` と実際の公演日を `starts`・`ends` に指定する。代表行には可能なら日替わり、同日昼夜、アンサンブル、注記付きの日程を含める。保存できた公式 HTML で、リンク一覧、配役表、前日ページ内の複数公演、区分見出し、日付範囲と昼夜指定を照合した。週間ページには期間の明示がないため、「今週のキャスト情報」と掲載更新日から月曜〜日曜を算出し、運用時は日本時間の現在の週と一致する場合に保存する。前日の配役表は日付を付け、時間帯が掲載されていない場合は未確認として扱う。未提供の週間詳細と、添付にない掲載形式は未検証。

運用開始の判断には、実ページとの照合、両ランタイムの接続結果、検証用 DB での初回保存・同じ配役の再実行・配役変更・取得失敗時の保持の確認が必要。本番反映は別途確認を取る。
