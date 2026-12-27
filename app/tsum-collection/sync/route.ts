import { createClient } from "@supabase/supabase-js";
import { fetchCatalogFeed, secureUrl } from "@/lib/tsum-collection/catalog";

export async function POST(request: Request) {
  const token = request.headers.get("authorization");
  if (!token?.startsWith("Bearer ") || token.length > 12000) return new Response(null, { status: 401 });

  const db = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!, {
    accessToken: async () => token.slice(7),
  });
  const { error: denied } = await db.rpc("tsum_catalog");
  if (denied) return new Response(null, { status: denied.code === "42501" ? 403 : 503 });
  const url = process.env.TSUM_SYNC_FEED_URL;
  if (!url || !secureUrl(url)) return Response.json({ error: "自動取得元が設定されていません。" }, { status: 503 });
  const id = crypto.randomUUID();
  const source = new URL(url).origin;
  try {
    const entries = await fetchCatalogFeed(url);
    const { data, error } = await db.rpc("tsum_import", { run_id: id, source, entries });
    if (error) throw new Error(error.message);
    return Response.json(data);
  } catch (error) {
    const message = error instanceof Error ? error.message : "取得に失敗しました。";
    await db.rpc("tsum_sync_failure", { run_id: id, source, message });
    return Response.json({ error: message }, { status: 502 });
  }
}
