import type { SupabaseClient } from "@supabase/supabase-js";
import { normalizeSheet, mondayOf, shift, tokyoDay } from "./model.ts";
import { discover, INDEX, officialReader, parseCastPage } from "./source.ts";
import { parseCapturedCastPage } from "./capture.ts";

type CastImport = string | { html: string; url?: string };
export type CastScope = "weekly" | "actual" | "both";

const message = (e: unknown) =>
  e instanceof Error ? e.message : "取得処理に失敗しました";
export async function runCast(
  db: SupabaseClient,
  mode: "scheduled" | "manual" | "import",
  input?: CastImport,
  scope: CastScope = "both",
) {
  const { data: id, error: beginError } = await db.rpc("wc_begin", {
    p_mode: mode,
  });
  if (beginError) throw new Error(beginError.message);
  if (!id) return;
  let failure: string | null = null;
  async function targetCount(n: number) {
    const { error } = await db
      .from("wc_runs")
      .update(mode === "import" ? { target_count: n } : { target_count: n, alert_scope: scope })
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
      const read = await officialReader(),
        targets = scope === "actual"
          ? [{ url: new URL("previous", INDEX).href, kind: "actual" as const }]
          : discover(await read(INDEX)).filter((target) => scope === "both" || target.kind === scope);
      let plannedSheets = targets.length;
      await targetCount(plannedSheets);
      const today = tokyoDay();
      for (const target of targets) {
        try {
          const sheets = parseCastPage(await read(target.url), target);
          if (sheets.length > 1) {
            plannedSheets += sheets.length - 1;
            await targetCount(plannedSheets);
          }
          const expectedDate =
            target.kind === "weekly" ? mondayOf(today) : shift(today, -1);
          if (sheets.some((sheet) => sheet.starts !== expectedDate)) {
            throw new Error("掲載期間と対象期間が一致しません");
          }
          for (const sheet of sheets) await record(sheet);
        } catch (e) {
          const { error } = await db
            .from("wc_observations")
            .insert({ run_id: id, url: target.url, error: message(e) });
          if (error) throw new Error("取得エラーを記録できません");
          failure = "一部の公演を取得できませんでした";
          if (
            /HTTP (3\d\d|401|403|429|5\d\d)|fetch failed|timeout/i.test(
              message(e),
            )
          )
            break;
        }
      }
    }
  } catch (e) {
    failure = message(e);
  }
  const { error } = await db
    .from("wc_runs")
    .update({ finished_at: new Date().toISOString(), error: failure })
    .eq("id", id)
    .is("finished_at", null);
  if (error) throw new Error("実行終了を記録できません");
  if (failure) throw new Error(failure);
}
