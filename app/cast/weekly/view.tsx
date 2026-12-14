import Link from "next/link";
import type { CurrentSheet, Entry } from "@/lib/weekly-cast/model";
import styles from "./weekly.module.css";

export type Params = Record<string, string>;
export const base = "/cast/weekly";
export const url = (q: Params = {}) => base + "?" + new URLSearchParams(q);
export const stamp = (s: string | null) =>
  s
    ? new Date(s).toLocaleString("ja-JP", {
        timeZone: "Asia/Tokyo",
        hour12: false,
      })
    : "未取得";
export const kindLabel = (k: string) =>
  k === "legacy"
    ? "過去キャスト（既存資料）"
    : k === "weekly"
      ? "週間予定"
      : "前日実績";
export const castText = (rows: Entry[]) =>
  rows.map((x) => [x.actor, x.raw].filter(Boolean).join(" ")).join("、") || "なし";
export function CastList({ entries }: { entries: Entry[] }) {
  const groups = new Map<string, Entry[]>();
  for (const entry of entries) {
    const key = `${entry.category}\u0000${entry.role}`;
    groups.set(key, [...(groups.get(key) ?? []), entry]);
  }
  return (
    <dl className={styles.cast}>
      {[...groups.values()].map((members, i) => (
        <div key={i}>
          <dt>{members[0].role || members[0].category}</dt>
          <dd>
            {members.map((e, index) => (
              <span key={e.actor + index}>
                {index > 0 && "、"}
                {e.actor ? (
                  <>
                    <Link href={url({ tab: "search", actor: e.actor })}>{e.actor}</Link>
                    <small>
                      {e.raw
                        ? e.raw + (e.slots.length ? "" : "（日程未確認）")
                        : "日程の個別指定なし"}
                    </small>
                  </>
                ) : <span>{e.raw}</span>}
              </span>
            ))}
          </dd>
        </div>
      ))}
    </dl>
  );
}
function Groups({ entries, fold }: { entries: Entry[]; fold: boolean }) {
  const groups = [...new Set(entries.map((e) => e.category))];
  return (
    <>
      {groups.map((group) => {
        const members = entries.filter((e) => e.category === group);
        return fold && /アンサンブル|クワイヤ/.test(group) ? (
          <details key={group}>
            <summary>
              {group}（{members.length}）
            </summary>
            <CastList entries={members} />
          </details>
        ) : (
          <section key={group}>
            <h3>{group}</h3>
            <CastList entries={members} />
          </section>
        );
      })}
    </>
  );
}
export function Card({ s }: { s: CurrentSheet }) {
  return (
    <article className={styles.card}>
      <p className={styles.meta}>
        {s.city || "開催地未掲載"}
        {s.theater && " ／ " + s.theater}
      </p>
      <h2>
        <Link href={url({ tab: "detail", id: s.id })}>{s.work}</Link>
      </h2>
      <p>{s.performance}</p>
      {s.revision > 1 && (
        <Link
          className={styles.changed}
          href={url({ tab: "changes", id: s.id })}
        >
          この週の配役変更あり
        </Link>
      )}
      <Groups entries={s.entries} fold />
    </article>
  );
}
export function Detail({ s, q }: { s: CurrentSheet; q: Params }) {
  const day = q.day || "",
    session = q.session || "";
  const matches = s.entries.filter((e) =>
    e.slots.some((x) => x.date === day && (!session || x.session === session)),
  );
  const uncertain = s.entries.filter(
    (e) =>
      !e.slots.length ||
      (!!session && e.slots.some((x) => x.date === day && !x.session)),
  );
  return (
    <article className={styles.card}>
      <Link href={url({ week: s.starts })}>← 週間キャスト</Link>
      <h2>{s.work}</h2>
      <p>
        {s.performance} ／ {s.city || "開催地未掲載"} {s.theater}
      </p>
      <p>
        {kindLabel(s.kind)}　{s.period_raw}
      </p>
      <form className={styles.bar}>
        <input type="hidden" name="tab" value="detail" />
        <input type="hidden" name="id" value={s.id} />
        <Link href={url({ tab: "detail", id: s.id })}>期間全体</Link>
        <label>
          公演日
          <input
            type="date"
            name="day"
            min={s.starts}
            max={s.ends}
            defaultValue={day}
            required
          />
        </label>
        <label>
          時間帯
          <select name="session" defaultValue={session}>
            <option value="">昼・夜すべて</option>
            <option>昼</option>
            <option>夜</option>
          </select>
        </label>
        <button>日付指定キャストを表示</button>
      </form>
      {day ? (
        <>
          <h3>
            {day} {session} 配役
          </h3>
          {matches.length ? (
            <Groups entries={matches} fold={false} />
          ) : (
            <p>該当する確定情報はありません。</p>
          )}
          {uncertain.length > 0 && (
            <details open>
              <summary>出演日・時間帯が未確認（{uncertain.length}）</summary>
              <CastList entries={uncertain} />
            </details>
          )}
        </>
      ) : (
        <Groups entries={s.entries} fold={false} />
      )}
      <footer>
        公式更新 {s.updated_raw || "未掲載"} ／ この公演の最終取得成功 {stamp(s.observed_at)}
        　
        <a href={s.url} rel="noreferrer" target="_blank">
          公式キャストページ ↗
        </a>
      </footer>
    </article>
  );
}
export function Pages({
  q,
  page,
  more,
}: {
  q: Params;
  page: number;
  more: boolean;
}) {
  return (
    <nav className={styles.bar} aria-label="結果のページ">
      {page > 1 && (
        <Link href={url({ ...q, page: String(page - 1) })}>前の結果</Link>
      )}
      {(more || page > 1) && <span>{page}ページ</span>}
      {more && (
        <Link href={url({ ...q, page: String(page + 1) })}>次の結果</Link>
      )}
    </nav>
  );
}
