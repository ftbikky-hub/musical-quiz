import { createClient } from "@supabase/supabase-js";
import { fetchCatalogFeed, secureUrl } from "../lib/tsum-collection/catalog.ts";

const { TSUM_SUPABASE_URL: databaseUrl, TSUM_SUPABASE_SERVICE_ROLE_KEY: key, TSUM_SYNC_FEED_URL: url } = process.env;
if (!databaseUrl || !key || !url || !secureUrl(url)) throw new Error("ツムツム専用の接続・配信設定を確認してください。");
const db = createClient(databaseUrl, key, { auth: { persistSession: false, autoRefreshToken: false } });
const id = crypto.randomUUID();
const source = new URL(url).origin;
try {
  const entries = await fetchCatalogFeed(url);
  const { data, error } = await db.rpc("tsum_import", { run_id: id, source, entries });
  if (error) throw new Error(error.message);
  console.log(JSON.stringify(data));
} catch (error) {
  const message = error instanceof Error ? error.message : "取得に失敗しました。";
  const { error: writeError } = await db.rpc("tsum_sync_failure", { run_id: id, source, message });
  if (writeError) console.error("取得失敗の記録に失敗しました。", writeError.code);
  console.error(message);
  process.exitCode = 1;
}
