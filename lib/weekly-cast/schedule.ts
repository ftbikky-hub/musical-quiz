import type { SupabaseClient } from "@supabase/supabase-js";
import { shift, tokyoDay } from "./model.ts";
import type { CastScope } from "./run.ts";
import { classifyCastFailure, completeCastRun, includesCastScope, type CastRun } from "./reliability.ts";

// Derive slots from actual start time, not the possibly delayed cron timestamp.
export function scheduleWindow(now: Date) {
  const hour = 60 * 60 * 1000;
  const weeklyStart = new Date(Math.floor((now.getTime() + hour) / (2 * hour)) * (2 * hour) - hour);
  const actualStart = new Date(tokyoDay(now) + "T03:00:00.000Z");
  return { weeklyStart, actualStart };
}
export async function dueCastScope(db: SupabaseClient, now = new Date()): Promise<CastScope | null> {
  const settings = await db.from("wc_settings").select("enabled").single();
  if (settings.error || !settings.data) throw new Error("自動取得設定を確認できません");
  if (!settings.data.enabled) return null;
  const { weeklyStart, actualStart } = scheduleWindow(now);
  const actualPossible = now >= actualStart;
  const start = actualPossible && actualStart < weeklyStart ? actualStart : weeklyStart;
  const { data, error } = await db.from("wc_run_summary")
    .select("id,mode,started_at,finished_at,error,alert_scope,target_count,success_count")
    .in("mode", ["manual", "scheduled"]).gte("started_at", start.toISOString())
    .order("started_at", { ascending: false }).limit(1000);
  if (error || !data) throw new Error("自動取得の実行枠を確認できません");
  const runs = data as CastRun[];
  const sorted = [...runs].sort((a,b) => b.started_at.localeCompare(a.started_at));
  // A denial is never an invitation to use the backup slot. A later successful
  // manual check is required before resuming within this lookback window.
  const lastDenied = sorted.find(r => r.error && classifyCastFailure(r.error) === "stop");
  if (lastDenied && !sorted.some(r => r.mode === "manual" && completeCastRun(r) && r.started_at > lastDenied.started_at)) return null;
  if (sorted.some(r => !r.finished_at && now.getTime()-Date.parse(r.started_at) < 15*60_000)) return null;
  if (sorted[0] && now.getTime()-Date.parse(sorted[0].started_at) < 10*60_000) return null;
  const weeklyRuns = runs.filter(r => includesCastScope(r,"weekly") && new Date(r.started_at) >= weeklyStart);
  const weekly = !weeklyRuns.some(completeCastRun) && weeklyRuns.length < 2;
  const actualRuns = actualPossible ? runs.filter(r => includesCastScope(r,"actual") && new Date(r.started_at) >= actualStart) : [];
  const completedActual = actualRuns.filter(completeCastRun);
  let actualSaved = false;
  if (completedActual.length) {
    const observations = await db.from("wc_observations")
      .select("run_id,wc_periods!inner(kind,starts)")
      .in("run_id", completedActual.map(r => r.id)).is("error", null)
      .not("version_id", "is", null).eq("wc_periods.kind","actual")
      .eq("wc_periods.starts",shift(tokyoDay(now),-1)).limit(1);
    if (observations.error) throw new Error("前日実績の保存状況を確認できません");
    actualSaved = !!observations.data?.length;
  }
  const lastActual = [...actualRuns].sort((a,b) => b.started_at.localeCompare(a.started_at))[0];
  // First backup after 30 minutes; later attempts are two hours apart.
  // At most eight attempts, leaving recovery opportunities until late that day.
  const retryDelay = actualRuns.length < 2 ? 30*60_000 : 2*60*60_000;
  const actual = actualPossible && !actualSaved && actualRuns.length < 8 &&
    (!lastActual || now.getTime()-Date.parse(lastActual.started_at) >= retryDelay);
  return weekly && actual ? "both" : weekly ? "weekly" : actual ? "actual" : null;
}
