import "server-only";
import { readDatabase } from "./owner";
import type { WeeklyCastHistoryRow } from "@/lib/supabase/types";

const columns =
  "id,kind,starts,ends,work,performance,city,actor,role,category,raw,day,session";

/**
 * 自動取得キャストを既存の過去キャスト画面へ渡すための読み取り専用クエリ。
 * service_role はサーバー内だけで使い、ブラウザへキーは渡さない。
 */
export async function fetchWeeklyCastHistory(actor?: string) {
  const db = readDatabase();
  if (!db) return [] as WeeklyCastHistoryRow[];

  let query = db
    .from("wc_search")
    .select(columns)
    .order("filter_start", { ascending: false })
    .order("id")
    .order("category")
    .order("role")
    .order("actor")
    .order("raw")
    .order("session")
    .range(0, 9999);
  if (actor) query = query.eq("actor", actor);
  const { data, error } = await query;
  if (error) throw error;

  const rows = (data ?? []) as WeeklyCastHistoryRow[];
  const seen = new Set<string>();
  return rows.filter((row) => {
    const key = [
      row.id,
      row.kind,
      row.actor,
      row.role,
      row.category,
      row.day ?? "",
      row.session ?? "",
      row.raw,
    ].join("\u0000");
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}
