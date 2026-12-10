import type { SupabaseClient } from "@supabase/supabase-js";
import {
  addFavorite,
  markFavoriteNotificationsRead,
  removeFavorite,
} from "./actions";
import Link from "next/link";
import { stamp, url } from "./view";
import styles from "./weekly.module.css";

type FavoriteRow = {
  actor: string;
  id: string;
  starts: string;
  ends: string;
  work: string;
  performance: string;
  city: string;
  theater: string;
  role: string;
  category: string;
  slots: { date: string; session: string | null }[];
};
type NotificationRow = {
  id: string;
  actor: string;
  kind: "cast_change" | "work_move";
  created_at: string;
  before_cast: { actor: string; role: string; category: string }[];
  after_cast: { actor: string; role: string; category: string }[];
};

const members = (rows: { actor: string }[]) =>
  [...new Set(rows.map((row) => row.actor))].sort((a, b) => a.localeCompare(b, "ja"));

export async function Favorites({ db }: { db: SupabaseClient }) {
  const [favorites, current, notifications] = await Promise.all([
    db.from("wc_favorites").select("actor,created_at").order("actor"),
    db.from("wc_favorite_current").select("*").order("actor").order("starts", { ascending: false }),
    db
      .from("wc_notifications")
      .select("id,actor,kind,created_at,before_cast,after_cast")
      .is("read_at", null)
      .order("created_at", { ascending: false })
      .limit(100),
  ]);
  if (favorites.error || current.error || notifications.error)
    throw new Error("お気に入り俳優を読み込めません");

  const favoriteNames = members(favorites.data ?? []);
  const currentRows = (current.data ?? []) as FavoriteRow[];
  const noticeRows = (notifications.data ?? []) as NotificationRow[];
  const currentByActor = new Map<string, FavoriteRow[]>();
  for (const row of currentRows) {
    const rows = currentByActor.get(row.actor) ?? [];
    rows.push(row);
    currentByActor.set(row.actor, rows);
  }

  return (
    <>
      <section className={styles.card}>
        <h2>お気に入り俳優</h2>
        <p><Link href={url({ tab: "alerts", favorites: "1" })}>お気に入り俳優の変更通知 →</Link></p>
        <p>俳優名を登録すると、現在の週間キャストと配役変更・出演作品の移動を確認できます。</p>
        <form action={addFavorite} className={styles.bar}>
          <label>
            俳優名
            <input name="actor" list="favorite-actors" maxLength={200} required />
          </label>
          <button>登録</button>
          <datalist id="favorite-actors">
            {favoriteNames.map((actor) => <option key={actor} value={actor} />)}
          </datalist>
        </form>
        {!favoriteNames.length && <p className={styles.empty}>お気に入り俳優はまだ登録されていません。</p>}
        {favoriteNames.map((actor) => (
          <article key={actor} className={styles.favorite}>
            <div className={styles.bar}>
              <h3>{actor}</h3>
              <form action={removeFavorite}>
                <input type="hidden" name="actor" value={actor} />
                <button>解除</button>
              </form>
            </div>
            {currentByActor.get(actor)?.length ? (
              <ul>
                {currentByActor.get(actor)!.map((row, index) => (
                  <li key={`${row.id}-${row.role}-${index}`}>
                    {row.work} ／ {row.role || row.category}（{row.city || "開催地未掲載"}）
                    <small> {row.starts}〜{row.ends}　{row.performance}</small>
                  </li>
                ))}
              </ul>
            ) : <p>現在の週間キャストには掲載されていません。</p>}
          </article>
        ))}
      </section>
      <section className={styles.card}>
        <div className={styles.bar}>
          <h2>未確認の変更</h2>
          {noticeRows.length > 0 && (
            <form action={markFavoriteNotificationsRead}>
              <button>すべて確認済みにする</button>
            </form>
          )}
        </div>
        {!noticeRows.length ? <p>未確認の変更はありません。</p> : (
          <ul className={styles.results}>
            {noticeRows.map((row) => (
              <li key={row.id}>
                <strong>{row.actor}</strong>　{row.kind === "work_move" ? "出演作品の移動" : "キャスト変更"}
                <small>　{stamp(row.created_at)}</small>
                {row.kind === "cast_change" && (
                  <p>変更前：{row.before_cast.map((cast) => cast.actor).join("、") || "なし"}<br />
                    変更後：{row.after_cast.map((cast) => cast.actor).join("、") || "なし"}</p>
                )}
              </li>
            ))}
          </ul>
        )}
      </section>
    </>
  );
}
