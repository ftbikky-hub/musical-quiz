import { createClient } from "@supabase/supabase-js";
import { isDeepStrictEqual } from "node:util";
import { runCast } from "../lib/weekly-cast/run.ts";
import { flushCastPush } from "../lib/weekly-cast/push.ts";
import { dueCastScope } from "../lib/weekly-cast/schedule.ts";
if (process.env.SHIKI_CAST_SOURCE_REVIEWED !== "true") {
  console.log("公式サイトの確認待ち。取得をスキップしました。");
} else {
  const db = createClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.SUPABASE_SERVICE_ROLE_KEY!,
    { auth: { persistSession: false, autoRefreshToken: false } },
  );
  const requested = process.env.SHIKI_CAST_SCOPE ?? "both";
  if (requested !== "weekly" && requested !== "actual" && requested !== "both" && requested !== "auto")
    throw new Error("SHIKI_CAST_SCOPE が不正です");
  const scope = requested === "auto" ? await dueCastScope(db) : requested;
  if (!scope) {
    console.log("この枠の公式取得は実行済みです。");
  } else {
    try {
      await runCast(db, "scheduled", undefined, scope, {
        report: console.log,
        afterSave: process.env.SHIKI_CAST_VERIFY === "true" ? async (sheet) => {
          const { data: saved, error } = await db.from("wc_current")
            .select("entries,ends,period_raw,updated_raw,url,theater")
            .eq("kind", sheet.kind).eq("starts", sheet.starts)
            .eq("work", sheet.work).eq("performance", sheet.performance).eq("city", sheet.city)
            .single();
          if (error || !saved || saved.ends !== sheet.ends || saved.url !== sheet.url ||
              saved.period_raw !== sheet.periodRaw || saved.updated_raw !== sheet.updatedRaw ||
              saved.theater !== sheet.theater || !isDeepStrictEqual(saved.entries, sheet.entries))
            throw new Error(`公式掲載と保存内容が一致しません（${sheet.performance}）`);
          console.log(`公式掲載との保存照合 一致 ${sheet.kind} ${sheet.starts} ${sheet.performance}`);
        } : undefined,
      });
    } finally {
      await flushCastPush(db);
    }
  }
}
