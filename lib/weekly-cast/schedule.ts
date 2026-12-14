import type { SupabaseClient } from "@supabase/supabase-js";
import { tokyoDay } from "./model.ts";
import type { CastScope } from "./run.ts";

// Odd UTC hours correspond to even JST hours. Derive the slot from the actual
// start because GitHub may start a scheduled job hours after its cron time.
export function scheduleWindow(now: Date) {
  const hour = 60 * 60 * 1000;
  const weeklyStart = new Date(Math.floor((now.getTime() + hour) / (2 * hour)) * (2 * hour) - hour);
  const actualStart = new Date(tokyoDay(now) + "T03:00:00.000Z");
  return { weeklyStart, actualStart };
}

export async function dueCastScope(db: SupabaseClient, now = new Date()): Promise<CastScope | null> {
  const { weeklyStart, actualStart } = scheduleWindow(now);
  const actualPossible = now >= actualStart;
  const start = actualPossible && actualStart < weeklyStart ? actualStart : weeklyStart;
  const { data, error } = await db.from("wc_runs")
    .select("started_at,alert_scope")
    .eq("mode", "scheduled")
    .gte("started_at", start.toISOString());
  if (error) throw new Error("自動取得の実行枠を確認できません");
  const attempted = (kind: "weekly" | "actual", since: Date) => data.some((run) =>
    new Date(run.started_at) >= since && [null, "both", kind].includes(run.alert_scope));
  const weekly = !attempted("weekly", weeklyStart);
  const actual = actualPossible && !attempted("actual", actualStart);
  return weekly && actual ? "both" : weekly ? "weekly" : actual ? "actual" : null;
}
