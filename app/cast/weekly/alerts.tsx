import Link from "next/link";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Entry } from "@/lib/weekly-cast/model";
import { pushConfig } from "@/lib/weekly-cast/push";
import { markCastAlert } from "./actions";
import { PostDraft, PushSettings } from "./alert-controls";
import { Pages, castText, stamp, url, type Params } from "./view";
import styles from "./weekly.module.css";

type Change = { category: string; role: string; before: Entry[]; after: Entry[] };
type Move = { actor: string; from: string; to: string; beforeRoles: string[]; afterRoles: string[] };
type Alert = {
  id: string; kind: "weekly" | "actual"; starts: string; ends: string;
  work: string; performance: string; city: string; source_url: string;
  changes: Change[]; moves: Move[]; favorites: string[];
  detected_at: string; read_at: string | null;
};
const detail = (id: string) => url({ tab: "alerts", notice: id });
const list = url({ tab: "alerts" });
const kindLabel = (kind: Alert["kind"]) => kind === "weekly" ? "週間予定キャスト" : "前日出演実績の掲載訂正";
const validId = /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i;
const period = (row: Alert) => row.starts === row.ends ? row.starts : `${row.starts}〜${row.ends}`;
const roleLabel = (change: Change) => change.role || change.category;

function draftText(row: Alert) {
  const hashtag = row.work.normalize("NFKC").replace(/[^\p{L}\p{N}_]/gu, "");
  return [
    `劇団四季『${row.work}』${row.city ? `（${row.city}）` : ""}`,
    `${kindLabel(row.kind)}｜対象 ${period(row)}`,
    ...row.changes.map((c) => `${roleLabel(c)}：${castText(c.before)} → ${castText(c.after)}`),
    ...row.moves.map((m) => `${m.actor}の掲載作品：『${m.from}』${m.beforeRoles.join("・")} → 『${m.to}』${m.afterRoles.join("・")}`),
    `確認 ${stamp(row.detected_at)}（日本時間）`,
    `情報元 劇団四季公式サイト ${row.source_url}`,
    ...(hashtag ? [`#${hashtag}`] : []),
  ].join("\n");
}

export async function Alerts({ db, q, page }: { db: SupabaseClient; q: Params; page: number }) {
  if (q.settings === "1") {
    const config = await pushConfig(db);
    return <><p><Link href={list}>← 通知一覧</Link></p><PushSettings publicKey={config.public_key} /></>;
  }
  if (q.notice) {
    if (!validId.test(q.notice)) return <p>通知が見つかりません。</p>;
    const { data: row, error } = await db.from("wc_alerts").select("*").eq("id", q.notice).maybeSingle<Alert>();
    if (error) throw error;
    if (!row) return <p>通知が見つかりません。</p>;
    return (
      <>
        <article className={styles.card}>
          <Link href={list}>← 通知一覧</Link>
          <h2>{row.work}</h2>
          <p>{row.performance} ／ {row.city || "開催地未掲載"}</p>
          <p>{kindLabel(row.kind)} ／ {period(row)}</p>
          <p>掲載確認 {stamp(row.detected_at)}（日本時間）</p>
          <p>{row.read_at ? `確認済み ${stamp(row.read_at)}（日本時間）` : "未確認"}</p>
          <form action={markCastAlert} className={styles.bar}>
            <input type="hidden" name="notice" value={row.id} />
            <input type="hidden" name="read" value={row.read_at ? "no" : "yes"} />
            <button>{row.read_at ? "未確認に戻す" : "確認済みにする"}</button>
          </form>
          {row.favorites.length > 0 && <strong className={styles.changed}>お気に入り俳優　{row.favorites.join("、")}</strong>}
          <ul className={styles.results}>
            {row.changes.map((c) => (
              <li key={JSON.stringify([c.category, c.role])}>
                <h3>{roleLabel(c)}</h3>
                <p>変更前　{castText(c.before)}</p>
                <p>変更後　{castText(c.after)}</p>
              </li>
            ))}
            {row.moves.map((m) => (
              <li key={JSON.stringify(m)}>
                <h3>{m.actor}の掲載作品の移動</h3>
                <p>『{m.from}』{m.beforeRoles.join("・")} → 『{m.to}』{m.afterRoles.join("・")}</p>
              </li>
            ))}
          </ul>
          <a href={row.source_url} target="_blank" rel="noopener noreferrer">情報元 劇団四季公式サイト ↗</a>
        </article>
        <PostDraft initial={draftText(row)} />
      </>
    );
  }

  const state = q.state === "read" ? "read" : q.state === "all" ? "all" : "unread";
  let query = db.from("wc_alerts").select("id,work,city,kind,starts,ends,detected_at,read_at,favorites,changes,moves");
  if (state === "read") query = query.not("read_at", "is", null);
  if (state === "unread") query = query.is("read_at", null);
  if (q.favorites === "1") query = query.neq("favorites", "{}");
  const offset = (page - 1) * 30;
  const { data, error } = await query.order("detected_at", { ascending: false }).order("id")
    .range(offset, offset + 30).returns<Alert[]>();
  if (error) throw error;
  return (
    <>
      <section className={styles.card}>
        <h2>キャスト変更通知</h2>
        <Link href={url({ tab: "alerts", settings: "1" })}>端末の通知設定 →</Link>
        <form className={styles.bar}>
          <input type="hidden" name="tab" value="alerts" />
          <label>表示
            <select name="state" defaultValue={state}>
              <option value="unread">未確認</option>
              <option value="read">確認済み</option>
              <option value="all">すべて</option>
            </select>
          </label>
          <label><input type="checkbox" name="favorites" value="1" defaultChecked={q.favorites === "1"} /> お気に入り俳優のみ</label>
          <button>表示</button>
        </form>
      </section>
      {data.length ? (
        <ul className={styles.results}>
          {data.slice(0, 30).map((row) => (
            <li key={row.id}>
              <small>{row.read_at ? "確認済み" : "未確認"} ／ {stamp(row.detected_at)}（日本時間）</small>
              <h3><Link href={detail(row.id)}>{row.work}{row.city && `（${row.city}）`}</Link></h3>
              <p>{kindLabel(row.kind)} ／ {period(row)} ／ {row.changes.length}役・区分の変更{row.moves.length > 0 && " ／ 出演作品の移動"}</p>
              {row.favorites.length > 0 && <strong className={styles.changed}>お気に入り　{row.favorites.join("、")}</strong>}
            </li>
          ))}
        </ul>
      ) : <p className={styles.empty}>該当する通知はありません。</p>}
      <Pages q={q} page={page} more={data.length > 30} />
    </>
  );
}
