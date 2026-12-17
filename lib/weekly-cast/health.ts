import { createHash, timingSafeEqual } from "node:crypto";
import type { SupabaseClient } from "@supabase/supabase-js";
import { shift, tokyoDay } from "./model.ts";
import { classifyCastFailure, completeCastRun, type CastRun } from "./reliability.ts";

export interface CastHealthIssue { key: string; message: string }
export interface CastCoverage { run_id: string; wc_periods: { kind: string; starts: string } }
export interface CastHealthInput {
  enabled: boolean; runs: CastRun[]; observations: CastCoverage[];
  lastWeeklySuccess: CastRun | null; lastScheduled: CastRun | null;
}
export function assessCastHealth(input: CastHealthInput, now = new Date()) {
  const day = tokyoDay(now), yesterday = shift(day,-1), start = shift(day,-14);
  const issues: CastHealthIssue[] = [];
  const ordered = [...input.runs].sort((a,b) => b.started_at.localeCompare(a.started_at));
  const latestNetwork = ordered.find(r => r.mode !== "import");
  if (latestNetwork?.error && classifyCastFailure(latestNetwork.error) === "stop")
    issues.push({ key: "source-blocked", message: "公式サイトのアクセス拒否・制限を検知し、自動取得を停止しています。所有者による確認が必要です。" });
  const complete = new Set(input.runs.filter(r => r.mode !== "import" && completeCastRun(r)).map(r => r.id));
  const days = new Set(input.observations.filter(o => complete.has(o.run_id) && o.wc_periods.kind === "actual").map(o => o.wc_periods.starts));
  const storedDays = [...days].filter(d => d >= start && d <= yesterday).sort();
  const first = storedDays[0] ?? yesterday;
  const afterActualDeadline = now.getTime() >= Date.parse(day+"T13:30:00+09:00");
  const missingActualDays: string[] = [];
  const end = afterActualDeadline ? yesterday : shift(yesterday,-1);
  for (let date=first; date<=end; date=shift(date,1)) if (!days.has(date)) missingActualDays.push(date);
  const lastSuccess = input.lastWeeklySuccess?.finished_at ?? null;
  const lastScheduled = input.lastScheduled?.started_at ?? null;
  if (input.enabled) {
    if (!lastSuccess || now.getTime()-Date.parse(lastSuccess) >= 3*60*60_000)
      issues.push({ key: "weekly-stale", message: lastSuccess ? "週間キャストの最終全件成功から3時間以上経過しています。" : "週間キャストの正常取得をまだ確認できません。" });
    if (!lastScheduled || now.getTime()-Date.parse(lastScheduled) >= 3*60*60_000)
      issues.push({ key: "runner-stale", message: "3時間以上、定期取得の開始記録がありません。GitHub Actionsの停止・無効化・遅延等を確認してください。" });
    for (const date of missingActualDays)
      issues.push({ key: "actual-missing:"+date, message: date+"の前日実績を公式から全件取得した記録がありません（手動ファイル取り込みは全件取得の証明と分けます）。公式未掲載・休演・取得失敗を確認してください（欠損の可能性であり休演を断定しません）。" });
  }
  return { version: 1, checkedAt: now.toISOString(), enabled: input.enabled, lastWeeklySuccessAt: lastSuccess, lastScheduledAttemptAt: lastScheduled, yesterday, missingActualDays, issues };
}
async function allRows<T>(query: () => { range: (from: number,to: number) => PromiseLike<{data: unknown[] | null; error: unknown}> }): Promise<T[]> {
  const rows: T[] = [];
  for (let offset=0; offset<20000; offset+=1000) {
    const result = await query().range(offset,offset+999);
    if (result.error || !result.data) throw new Error("取得監視データを読み込めません");
    rows.push(...result.data as T[]);
    if (result.data.length<1000) return rows;
  }
  throw new Error("取得監視データが上限を超えました。監視を正常扱いにせず確認してください");
}
export async function loadCastHealth(db: SupabaseClient, now = new Date()) {
  const from = shift(tokyoDay(now),-14), until = now.toISOString();
  const [settings,runs,observations,success,scheduled] = await Promise.all([
    db.from("wc_settings").select("enabled").single(),
    allRows<CastRun>(() => db.from("wc_run_summary").select("*")
      .in("mode",["manual","scheduled","import"]).gte("started_at",from+"T00:00:00+09:00")
      .lte("started_at",until).order("started_at",{ascending:false}).order("id")),
    allRows<CastCoverage>(() => db.from("wc_observations")
      .select("run_id,wc_periods!inner(kind,starts)")
      .eq("wc_periods.kind","actual").gte("wc_periods.starts",from)
      .lt("wc_periods.starts",tokyoDay(now)).is("error",null).not("version_id","is",null)
      .lte("observed_at",until).order("observed_at",{ascending:false}).order("id")),
    db.from("wc_run_summary").select("*").in("mode",["manual","scheduled"])
      .or("alert_scope.is.null,alert_scope.in.(weekly,both)").is("error",null)
      .not("finished_at","is",null).gt("target_count",0).eq("failed_count",0)
      .order("finished_at",{ascending:false}).limit(1).maybeSingle(),
    db.from("wc_run_summary").select("*").eq("mode","scheduled")
      .order("started_at",{ascending:false}).limit(1).maybeSingle(),
  ]);
  if (settings.error || !settings.data || success.error || scheduled.error) throw new Error("取得監視の接続状況を読み込めません");
  return assessCastHealth({ enabled: settings.data.enabled, runs, observations,
    lastWeeklySuccess: success.data, lastScheduled: scheduled.data },now);
}
export function castMonitorAuthorized(request: Request, secret = process.env.SHIKI_CAST_MONITOR_SECRET) {
  if (!secret || secret.length<32 || secret.length>256) return false;
  const supplied = request.headers.get("authorization") ?? "";
  if (!supplied.startsWith("Bearer ") || supplied.length>264) return false;
  const digest = (s: string) => createHash("sha256").update(s).digest();
  return timingSafeEqual(digest(supplied.slice(7)),digest(secret));
}
export async function castMonitorResponse(request: Request, db: SupabaseClient | null, secret = process.env.SHIKI_CAST_MONITOR_SECRET) {
  const headers = { "Cache-Control":"no-store, private" };
  if (!castMonitorAuthorized(request,secret)) return Response.json({error:"認証が必要です"},{status:401,headers});
  if (!db) return Response.json({error:"取得監視を確認できません"},{status:503,headers});
  try { return Response.json(await loadCastHealth(db),{headers}); }
  catch { return Response.json({error:"取得監視を確認できません"},{status:503,headers}); }
}
