import { createClient } from "@supabase/supabase-js";
import { runCast } from "../lib/weekly-cast/run.ts";
import { flushCastPush } from "../lib/weekly-cast/push.ts";
if (process.env.SHIKI_CAST_SOURCE_REVIEWED !== "true") {
  console.log("公式サイトの確認待ち。取得をスキップしました。");
} else {
  const db = createClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.SUPABASE_SERVICE_ROLE_KEY!,
    { auth: { persistSession: false, autoRefreshToken: false } },
  );
  const scope = process.env.SHIKI_CAST_SCOPE ?? "both";
  if (scope !== "weekly" && scope !== "actual" && scope !== "both")
    throw new Error("SHIKI_CAST_SCOPE が不正です");
  try {
    await runCast(db, "scheduled", undefined, scope);
  } finally {
    await flushCastPush(db);
  }
}
