import Link from "next/link";
import type { Metadata } from "next";
import type { SupabaseClient } from "@supabase/supabase-js";
import { PageHeading } from "@/components/theatre/PageHeading";
import { ownerDatabase, readDatabase, recoveryOwner } from "@/lib/weekly-cast/owner";
import {
  changeLabels,
  isoDay,
  mondayOf,
  shift,
  tokyoDay,
  type CurrentSheet,
} from "@/lib/weekly-cast/model";
import { fetchCast, requestOwnerRecovery, setOwnerPassword, signIn, signOut } from "./actions";
import {
  Card,
  Detail,
  Pages,
  base,
  castText,
  kindLabel,
  stamp,
  url,
  type Params,
} from "./view";
import { Admin } from "./admin";
import { Favorites } from "./favorites";
import { Search } from "./search";
import { Alerts } from "./alerts";
import { PushMaintenance } from "./alert-controls";
import { pushConfig } from "@/lib/weekly-cast/push";
import { CastRunStatus, castRunStatus } from "./run-status";
import styles from "./weekly.module.css";

export const metadata: Metadata = {
  title: "キャスト情報 | THEATRE NOTES",
  robots: { index: false, follow: false },
  manifest: "/cast-alerts.webmanifest",
};
export const dynamic = "force-dynamic";
export const maxDuration = 240;
const tabs = {
  weekly: "週間キャスト",
  search: "キャスト検索",
  changes: "キャスト変更履歴",
  alerts: "変更通知",
  favorites: "お気に入り俳優",
  admin: "取得管理",
};
async function weekView(db: SupabaseClient, q: Params, isOwner: boolean) {
  const week = mondayOf(isoDay(q.week || "") ? q.week : tokyoDay());
  const [sheets, status] = await Promise.all([
    db
      .from("wc_current")
      .select("*")
      .eq("starts", week)
      .eq("kind", "weekly")
      .order("work")
      .order("city"),
    castRunStatus(db, true),
  ]);
  if (sheets.error)
    throw new Error("週間キャストを読み込めません");
  const filter = (q.find || "").trim().toLocaleLowerCase();
  const matches = (sheets.data as CurrentSheet[]).filter((s) =>
    [
      s.work,
      s.performance,
      s.city,
      s.theater,
      ...s.entries.flatMap((e) => [e.actor, e.role, e.category]),
    ].some((v) => v?.toLocaleLowerCase().includes(filter)),
  );
  return (
    <>
      <section className={styles.controls}>
        <p className={styles.meta}>対象期間</p>
        <h2>
          {week} 〜 {shift(week, 6)}
        </h2>
        <div className={styles.bar}>
          <Link href={url({ week: shift(week, -7), find: filter })}>
            ← 前週
          </Link>
          <Link href={base}>今週に戻る</Link>
          <Link href={url({ week: shift(week, 7), find: filter })}>翌週 →</Link>
        </div>
        <form className={styles.bar}>
          <label>
            日付選択
            <input type="date" name="week" defaultValue={week} required />
          </label>
          <label>
            公演・役名・俳優名
            <input type="search" name="find" defaultValue={q.find} />
          </label>
          <button>表示</button>
        </form>
        <div className={styles.bar}>
          <small><CastRunStatus status={status} /></small>
          {isOwner && process.env.SHIKI_CAST_SOURCE_REVIEWED === "true" ? (
            <form action={fetchCast}>
              <button>手動更新</button>
            </form>
          ) : (
            <Link href={url({ tab: "admin" })}>手動更新</Link>
          )}
        </div>
      </section>
      {matches.length ? (
        <div className={styles.grid}>
          {matches.map((s) => (
            <Card key={s.id} s={s} />
          ))}
        </div>
      ) : (
        <p className={styles.empty}>
          {filter
            ? "条件に合う公演はありません。"
            : "この週のキャストはまだ登録されていません。公式掲載の切り替え前は、前週を選んで確認できます。"}
        </p>
      )}
    </>
  );
}
async function content(db: SupabaseClient, q: Params, isOwner: boolean) {
  const page = Math.max(1, Math.min(100000, parseInt(q.page, 10) || 1));
  if (q.tab === "alerts") return <Alerts db={db} q={q} page={page} />;
  if (q.tab === "admin") return await Admin({ db, page });
  if (q.tab === "favorites") return await Favorites({ db });
  if (q.tab === "search") return await Search({ db, q, page });
  if (q.tab === "changes") {
    let query = db.from("wc_history").select("*");
    if (q.id) query = query.eq("period_id", q.id);
    const { data, error } = await query
      .order("recorded_at", { ascending: false })
      .order("id")
      .range((page - 1) * 40, page * 40);
    if (error) throw new Error("変更履歴を読み込めません");
    return (
      <>
        {q.id && <Link href={url({ tab: "changes" })}>全公演を表示</Link>}
        {data.length ? (
          <ul className={styles.results}>
            {data.slice(0, 40).map((r) => (
              <li key={r.id}>
                <small>
                  {stamp(r.recorded_at)} ／ {kindLabel(r.kind)} ／ {r.starts}
                </small>
                <h3>
                  <Link href={url({ tab: "detail", id: r.period_id })}>
                    {r.work}
                  </Link>
                  　{r.role || r.category}
                </h3>
                <strong>{changeLabels(r.before_cast, r.after_cast)}</strong>
                <p>変更前　{castText(r.before_cast)}</p>
                <p>変更後　{castText(r.after_cast)}</p>
              </li>
            ))}
          </ul>
        ) : (
          <p>配役の変更は記録されていません。</p>
        )}
        <Pages q={q} page={page} more={data.length > 40} />
      </>
    );
  }
  if (q.tab === "detail") {
    if (!/^[0-9a-f-]{36}$/i.test(q.id || ""))
      return <p>公演が見つかりません。</p>;
    const { data, error } = await db
      .from("wc_current")
      .select("*")
      .eq("id", q.id)
      .maybeSingle();
    if (error) throw new Error("公演詳細を読み込めません");
    return data ? (
      <Detail s={data as CurrentSheet} q={q} />
    ) : (
      <p>公演が見つかりません。</p>
    );
  }
  return await weekView(db, q, isOwner);
}
export default async function Page({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const q: Params = {};
  for (const [k, v] of Object.entries(await searchParams))
    if (typeof v === "string") q[k] = v.slice(0, 400);
  const ownerDb = await ownerDatabase();
  const readDb = readDatabase();
  const ownerOnly = q.tab === "admin" || q.tab === "favorites" || q.tab === "alerts";
  const passwordSetup = q.tab === "alerts" && q.recovery?.startsWith("password") && await recoveryOwner();
  const db = ownerOnly ? ownerDb : readDb;
  let notificationKey = "";
  let unconfirmedPushCount = 0;
  if (ownerDb && q.settings !== "1") {
    try { notificationKey = (await pushConfig(ownerDb)).public_key; } catch { /* Cast display stays available if notification setup fails. */ }
  }
  if (ownerDb) {
    const unconfirmed = await ownerDb.from("wc_push_deliveries").select("alert_id", {count:"exact",head:true})
      .is("displayed_at",null).not("accepted_at","is",null)
      .lte("accepted_at",new Date(Date.now()-15*60_000).toISOString());
    if (!unconfirmed.error) unconfirmedPushCount = unconfirmed.count ?? 0;
  }
  let panel;
  if (db) {
    try {
      panel = await content(db, q, Boolean(ownerDb));
    } catch {
      panel = (
        <p role="alert">
          キャスト情報を読み込めません。取得管理の設定とデータベースの接続を確認してください。
        </p>
      );
    }
  }
  return (
    <main className={styles.main}>
      <PageHeading
        section="cast"
        title="キャスト情報"
        actions={<Link href="/cast">過去キャスト一覧 →</Link>}
      />
      {passwordSetup ? (
        <section className={styles.card}>
          <h2>所有者パスワードを設定</h2>
          <form action={setOwnerPassword} className={styles.stack}>
            <label>新しいパスワード（12文字以上）
              <input type="password" name="password" minLength={12} maxLength={72} autoComplete="new-password" required />
            </label>
            <button>パスワードを設定</button>
          </form>
          {q.recovery === "password-error" && <p role="alert">保存できませんでした。別のパスワードをお試しください。</p>}
          {q.recovery === "password-invalid" && <p role="alert">12文字以上、UTF-8で72バイト以下のパスワードを入力してください。</p>}
        </section>
      ) : db ? (
        <>
          <nav aria-label="キャスト情報" className={styles.tabs}>
            {Object.entries(tabs).map(([key, label]) => (
              <Link
                key={key}
                aria-current={(q.tab || "weekly") === key ? "page" : undefined}
                href={url({ tab: key })}
              >
                {label}
              </Link>
            ))}
          </nav>
          {q.message && <p role="status">{q.message}</p>}
          {unconfirmedPushCount > 0 && <p role="status">通知サービス受付後15分以上、端末表示を確認できない通知が{unconfirmedPushCount}件あります。未配信か受信報告の通信失敗かは未確定です。 <Link href="/cast/weekly?tab=alerts&settings=1">通知設定で確認する →</Link></p>}
          {notificationKey && <PushMaintenance publicKey={notificationKey} />}
          {panel}
          {ownerDb && (
            <form className={styles.logout} action={signOut}>
              <button>ログアウト</button>
            </form>
          )}
        </>
      ) : ownerOnly ? (
        <section className={styles.card}>
          <h2>個人用キャスト情報</h2>
          <p>
            変更通知・取得管理・お気に入りを開くには、所有者のアカウントでログインしてください。
          </p>
          <form action={signIn} className={styles.stack}>
            <input type="hidden" name="tab" value={q.tab} />
            <input type="hidden" name="notice" value={q.notice} />
            <input type="hidden" name="settings" value={q.settings} />
            <label>
              メールアドレス
              <input
                name="email"
                type="email"
                autoComplete="username"
                required
              />
            </label>
            <label>
              パスワード
              <input
                name="password"
                type="password"
                autoComplete="current-password"
                required
              />
            </label>
            <button>ログイン</button>
          </form>
          {q.login && (
            <p role="alert">
              {q.login === "setup"
                ? "所有者アカウントの設定待ちです。"
                : "ログインできません。アカウントを確認してください。"}
            </p>
          )}
          <details open={Boolean(q.recovery && q.recovery !== "done")}>
            <summary>所有者パスワードの初回設定・再設定</summary>
            <form action={requestOwnerRecovery} className={styles.stack}>
              <label>所有者のメールアドレス
                <input name="email" type="email" autoComplete="email" required />
              </label>
              <button>設定用メールを送る</button>
            </form>
            {q.recovery === "sent" && <p role="status">対象のアドレスに設定用メールを送信しました。同じブラウザでリンクを開いてください。</p>}
            {q.recovery === "error" && <p role="alert">設定用メールを送れませんでした。時間をおいて再度お試しください。</p>}
            {(q.recovery === "expired" || q.recovery?.startsWith("password")) && <p role="alert">設定用リンクの期限が切れたか、別のブラウザで開かれました。メールを再送してください。</p>}
          </details>
          {q.recovery === "done" && <p role="status">パスワードを設定しました。設定したパスワードでログインしてください。</p>}
        </section>
      ) : (
        <section className={styles.card}>
          <h2>キャスト情報を表示できません</h2>
          <p>
            閲覧用データベースの設定を確認してください。所有者ログインは必要ありません。
          </p>
        </section>
      )}
    </main>
  );
}
