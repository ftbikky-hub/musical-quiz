import { createClient } from "@supabase/supabase-js";
import { verifySavedCast } from "../lib/weekly-cast/verify.ts";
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
          await verifySavedCast(db, sheet);
          console.log(`公式掲載との保存照合 一致 ${sheet.kind} ${sheet.starts} ${sheet.performance}`);
        } : undefined,
      });
    } finally {
      await flushCastPush(db);
    }
  }
}
