import Link from "next/link";
import type { SupabaseClient } from "@supabase/supabase-js";
import { CastSuggestion } from "@/components/cast/CastSuggestion";
import { searchPast } from "@/lib/weekly-cast/past-search";
import { isoDay } from "@/lib/weekly-cast/model";
import { supabase } from "@/lib/supabase/client";
import { kindLabel, Pages, url, type Params } from "./view";
import styles from "./weekly.module.css";

const fields = {
  actor: "俳優名",
  work: "作品名",
  role: "役名",
  city: "開催地",
  category: "出演者区分",
};
export async function Search({
  db,
  q,
  page,
}: {
  db: SupabaseClient;
  q: Params;
  page: number;
}) {
  let query = db.from("wc_search").select("*");
  for (const k of Object.keys(fields))
    if (q[k])
      query = query.ilike(k, "%" + q[k].replace(/[\\%_]/g, "\\$&") + "%");
  const invalid =
    (q.start && !isoDay(q.start)) ||
    (q.end && !isoDay(q.end)) ||
    (q.start && q.end && q.start > q.end);
  if (q.start && !invalid) query = query.gte("filter_end", q.start);
  if (q.end && !invalid) query = query.lte("filter_start", q.end);
  if (q.kind === "weekly" || q.kind === "actual")
    query = query.eq("kind", q.kind);
  const offset = (page - 1) * 50;
  const { data, error } = invalid
    ? { data: [], error: null }
    : q.kind === "legacy"
      ? await searchPast(q, offset)
      : await query
          .order("filter_start", { ascending: false })
          .order("id")
          .order("category")
          .order("role")
          .order("actor")
          .order("raw")
          .order("session")
          .range(offset, offset + 50);
  if (error) throw new Error("検索結果を取得できません");
  const legacy = q.actor
    ? await supabase
        .from("cast_performers")
        .select("id")
        .eq("name", q.actor)
        .limit(2)
    : null;
  return (
    <>
      <form className={styles.filters}>
        <input type="hidden" name="tab" value="search" />
        {Object.entries(fields).map(([key, label]) =>
          ["actor", "work", "role"].includes(key) ? (
            <CastSuggestion
              key={key + q[key]}
              field={key}
              label={label}
              initial={q[key] || ""}
            />
          ) : (
            <label key={key}>
              {label}
              <input name={key} defaultValue={q[key]} />
            </label>
          ),
        )}
        <label>
          開始日
          <input type="date" name="start" defaultValue={q.start} />
        </label>
        <label>
          終了日
          <input type="date" name="end" defaultValue={q.end} />
        </label>
        <label>
          情報種別
          <select name="kind" defaultValue={q.kind}>
            <option value="">公式掲載（週間・前日）</option>
            <option value="weekly">週間予定</option>
            <option value="actual">前日実績</option>
            <option value="legacy">過去キャスト（既存資料）</option>
          </select>
        </label>
        <button>検索する</button>
        <Link href={url({ tab: "search" })}>条件をクリア</Link>
      </form>
      {legacy?.data?.length === 1 && (
        <p>
          <Link href={"/cast/performer/" + legacy.data[0].id}>
            {q.actor} の過去キャスト記録を見る →
          </Link>
        </p>
      )}
      {invalid ? (
        <p>開始日と終了日を確認してください。</p>
      ) : !data?.length ? (
        <p>条件に合うキャストはありません。</p>
      ) : (
        <ul className={styles.results}>
          {data.slice(0, 50).map((r, i) => (
            <li key={i}>
              <small>
                {kindLabel(r.kind)}　{r.starts} 〜 {r.ends}
              </small>
              <p>
                <strong>{r.actor}</strong>　{r.role || r.category}　
                <Link
                  href={
                    r.kind === "legacy"
                      ? "/cast/performance/" + r.id
                      : url({ tab: "detail", id: r.id })
                  }
                >
                  {r.work}
                </Link>
              </p>
              <span>
                {r.city || "開催地未掲載"} ／{" "}
                {r.day
                  ? r.day + " " + (r.session || "時間帯未確認")
                  : "出演日未確認"}{" "}
                {r.raw && "（" + r.raw + "）"}
              </span>
            </li>
          ))}
        </ul>
      )}
      <Pages page={page} q={q} more={(data?.length ?? 0) > 50} />
    </>
  );
}
