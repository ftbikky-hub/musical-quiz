import { createClient } from "@supabase/supabase-js";
import { supabaseAdmin } from "@/lib/supabase/admin";
import policy from "@/data/tsum-public-sources.json";
import { runNativeCatalog } from "@/lib/tsum-collection/sources/run";

export const maxDuration = 60;

export async function POST(request: Request) {
  const token = request.headers.get("authorization");
  if (!token?.startsWith("Bearer ") || token.length > 12000) return new Response(null, { status: 401 });

  const db = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!, {
    accessToken: async () => token.slice(7),
  });
  const { data, error } = await db.rpc("tsum_native_status");
  if (error || !data) return new Response(null, { status: !data && (!error || error.code === "42501") ? 403 : 503 });
  if (!supabaseAdmin) return Response.json({ error: "サーバー側の同期接続が設定されていません。" }, { status: 503 });
  if (data.latest?.startedAt && Date.now() - Date.parse(data.latest.startedAt) < 60000) {
    return Response.json({ error: "直近の同期から1分後に再実行してください。" }, { status: 429 });
  }
  const { report } = await runNativeCatalog({
    mode: "daily", db: supabaseAdmin,
    policy: process.env.TSUM_SOURCE_POLICY || JSON.stringify(policy),
    detailLimit: 2, imageLimit: 0,
  });
  return Response.json(report, { status: report.status === "failed" ? 502 : 200 });
}
