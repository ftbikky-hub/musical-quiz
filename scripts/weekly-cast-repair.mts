import { createClient } from "@supabase/supabase-js";
import { mondayOf, shift, tokyoDay } from "../lib/weekly-cast/model.ts";
import { discover, INDEX, officialReader, parseCastPage } from "../lib/weekly-cast/source.ts";

if (process.env.SHIKI_CAST_SOURCE_REVIEWED !== "true")
  throw new Error("公式サイトの確認待ち。訂正を中止しました。");

const db = createClient(
  process.env.NEXT_PUBLIC_SUPABASE_URL!,
  process.env.SUPABASE_SERVICE_ROLE_KEY!,
  { auth: { persistSession: false, autoRefreshToken: false } },
);
const read = await officialReader();
const targets = discover(await read(INDEX));
const today = tokyoDay();
let repaired = 0;
for (const target of targets) {
  const sheets = parseCastPage(await read(target.url), target);
  const expected = target.kind === "weekly" ? mondayOf(today) : shift(today, -1);
  if (sheets.some((sheet) => sheet.starts !== expected))
    throw new Error(`${target.url}: 掲載期間と対象期間が一致しません`);
  for (const sheet of sheets) {
    const { error } = await db.rpc("wc_repair", { p: sheet });
    if (error) throw new Error(`${sheet.performance}: ${error.message}`);
    repaired++;
  }
}
console.log(`解析訂正を反映しました: ${repaired}公演（変更履歴は追加していません）`);
