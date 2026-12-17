import type { SupabaseClient } from "@supabase/supabase-js";
import { normalizeSheet, mondayOf, shift, tokyoDay, type CastSheet } from "./model.ts";
import { discover, INDEX, officialReader, parseCastPage } from "./source.ts";
import { parseCapturedCastPage } from "./capture.ts";
import { classifyCastFailure } from "./reliability.ts";

type CastImport = string | { html: string; url?: string };
export type CastScope = "weekly" | "actual" | "both";

const message = (e: unknown) =>
  e instanceof Error ? e.message : "取得処理に失敗しました";

export function validatePublishedPeriod(sheet: CastSheet, today: string) {
  const currentWeek = mondayOf(today);
  const valid = sheet.kind === "weekly"
    ? sheet.starts === currentWeek || sheet.starts === shift(currentWeek, -7)
    : sheet.starts < today;
  if (!valid) throw new Error(
    `公式掲載日が取得対象外です（${sheet.performance}、掲載 ${sheet.starts}、取得日 ${today}）`,
  );
}

export async function runCast(
  db: SupabaseClient,
  mode: "scheduled" | "manual" | "import",
  input?: CastImport,
  scope: CastScope = "both",
  options: { report?: (line: string) => void; afterSave?: (sheet: CastSheet) => Promise<void> } = {},
) {
  const { data: id, error: beginError } = await db.rpc("wc_begin", {
    p_mode: mode,
  });
  if (beginError) throw new Error(beginError.message);
  if (!id) return;
  let failure: string | null = null;
  async function stopAfterDenial(reason: string) {
    if (mode === "import" || classifyCastFailure(reason) !== "stop") return;
    const stopped = await db.from("wc_settings").update({ enabled: false }).eq("singleton", true);
    if (stopped.error) throw new Error(reason + " / 自動取得の停止を保存できません");
    options.report?.("アクセス拒否・制限のため自動取得を停止しました。所有者による確認が必要です。");
  }
  async function targetCount(n: number) {
    const { error } = await db
      .from("wc_runs")
      .update({ target_count: n })
      .eq("id", id);
    if (error) throw new Error("取得対象件数を記録できません");
  }
  async function record(sheet: ReturnType<typeof normalizeSheet>) {
    const { error } = await db.rpc("wc_record", { p_run: id, p: sheet });
    if (error)
      throw new Error("公演の保存に失敗しました（" + error.code + "）");
  }
  try {
    if (mode === "import") {
      if (typeof input === "object") {
        const sheets = parseCapturedCastPage(input.html, input.url);
        await targetCount(sheets.length);
        for (const sheet of sheets) await record(sheet);
      } else {
        await targetCount(1);
        let json: unknown;
        try {
          json = JSON.parse(input ?? "");
        } catch {
          throw new Error("JSONを読み取れません");
        }
        await record(normalizeSheet(json));
      }
    } else {
      const marked = await db.from("wc_runs").update({ alert_scope: scope }).eq("id", id);
      if (marked.error) throw new Error("取得範囲を記録できません");
      const read = await officialReader(),
        targets = scope === "actual"
          ? [{ url: new URL("previous", INDEX).href, kind: "actual" as const }]
          : discover(await read(INDEX)).filter((target) => scope === "both" || target.kind === scope);
      let plannedSheets = targets.length;
      await targetCount(plannedSheets);
      const today = tokyoDay();
      let consecutiveTemporaryFailures = 0;
      for (const target of targets) {
        try {
          const sheets = parseCastPage(await read(target.url), target);
          if (sheets.length > 1) {
            plannedSheets += sheets.length - 1;
            await targetCount(plannedSheets);
          }
          for (const sheet of sheets) validatePublishedPeriod(sheet, today);
          consecutiveTemporaryFailures = 0;
          for (const sheet of sheets) {
            await record(sheet);
            await options.afterSave?.(sheet);
            options.report?.(`保存 ${sheet.kind} ${sheet.starts} ${sheet.performance} ${sheet.entries.length}配役（${sheet.updatedRaw}）`);
          }
        } catch (e) {
          const reason = message(e);
          options.report?.(`取得エラー ${target.url} ${reason}`);
          const { error } = await db
            .from("wc_observations")
            .insert({ run_id: id, url: target.url, error: reason });
          if (error) throw new Error("取得エラーを記録できません");
          failure = "一部の公演を取得できませんでした（" + reason + "）";
          const type = classifyCastFailure(reason);
          await stopAfterDenial(reason);
          consecutiveTemporaryFailures = type === "temporary" ? consecutiveTemporaryFailures + 1 : 0;
          if (type === "stop" || consecutiveTemporaryFailures >= 2)
            break;
        }
      }
    }
  } catch (e) {
    failure = message(e);
    try { await stopAfterDenial(failure); } catch (pauseError) { failure = message(pauseError); }
  }
  const { error } = await db
    .from("wc_runs")
    .update({ finished_at: new Date().toISOString(), error: failure })
    .eq("id", id)
    .is("finished_at", null);
  if (error) throw new Error("実行終了を記録できません");
  options.report?.(`取得記録 ${id}（${scope}）`);
  if (failure) throw new Error(failure);
}
