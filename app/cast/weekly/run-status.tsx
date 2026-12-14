import type { SupabaseClient } from "@supabase/supabase-js";
import { stamp } from "./view";

export async function castRunStatus(db: SupabaseClient, weeklyOnly = false) {
  let attempts = db.from("wc_runs").select("started_at,finished_at,error")
    .in("mode", ["manual", "scheduled"]);
  let saves = db.from("wc_observations")
    .select(weeklyOnly ? "observed_at,wc_runs!inner(mode),wc_periods!inner(kind)" : "observed_at,wc_runs!inner(mode)")
    .in("wc_runs.mode", ["manual", "scheduled"])
    .is("error", null).not("version_id", "is", null);
  if (weeklyOnly) {
    attempts = attempts.or("alert_scope.is.null,alert_scope.in.(weekly,both)");
    saves = saves.eq("wc_periods.kind", "weekly");
  }
  const [last, saved] = await Promise.all([
    attempts.order("started_at", { ascending: false }).limit(1).maybeSingle(),
    saves.order("observed_at", { ascending: false }).limit(1).maybeSingle(),
  ]);
  if (last.error || saved.error) throw new Error("取得日時を読み込めません");
  return { last: last.data, savedAt: saved.data?.observed_at };
}

export function CastRunStatus({ status }: { status: Awaited<ReturnType<typeof castRunStatus>> }) {
  const { last, savedAt } = status;
  const result = !last ? "" : !last.finished_at ? "（実行中）" : last.error ? "（失敗・一部失敗）" : "（正常終了）";
  return (
    <>
      最終取得試行 {stamp(last?.started_at)}{result}
      <br />
      最終取得成功 {stamp(savedAt)}（一部成功を含む・日本時間）
    </>
  );
}
