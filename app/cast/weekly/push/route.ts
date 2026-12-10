import { ownerDatabase } from "@/lib/weekly-cast/owner";
import { isPushEndpoint, pushConfig, sendCastPush } from "@/lib/weekly-cast/push";

export async function POST(request: Request) {
  if (request.headers.get("origin") !== new URL(request.url).origin ||
      !request.headers.get("content-type")?.startsWith("application/json"))
    return new Response(null, { status: 403 });
  const db = await ownerDatabase();
  if (!db) return new Response(null, { status: 403 });

  try {
    const raw = await request.text();
    if (raw.length > 4096) return new Response(null, { status: 400 });
    const body = JSON.parse(raw);
    const endpoint = body?.endpoint;
    if (typeof endpoint !== "string" || endpoint.length > 2048 || !isPushEndpoint(endpoint))
      return new Response(null, { status: 400 });

    if (body.action === "status") {
      const saved = await db.from("wc_push_subscriptions").select("audience").eq("endpoint", endpoint).maybeSingle();
      return saved.error ? new Response(null, { status: 503 }) : Response.json(saved.data);
    }
    if (body.action === "disable") {
      const result = await db.from("wc_push_subscriptions").delete().eq("endpoint", endpoint);
      return new Response(null, { status: result.error ? 503 : 204 });
    }
    if (body.action === "test") {
      const saved = await db.from("wc_push_subscriptions").select("endpoint,keys").eq("endpoint", endpoint).maybeSingle();
      if (saved.error) return new Response(null, { status: 503 });
      if (!saved.data) return new Response(null, { status: 404 });
      await sendCastPush(saved.data, await pushConfig(db), {
        title: "キャスト変更通知", body: "この端末で通知を受け取れます。",
      });
      return new Response(null, { status: 204 });
    }
    const { p256dh, auth } = body.keys ?? {};
    if (body.action !== "subscribe" || !["all", "favorites"].includes(body.audience) ||
        typeof p256dh !== "string" || !/^[\w-]{87}$/.test(p256dh) ||
        typeof auth !== "string" || !/^[\w-]{22}$/.test(auth))
      return new Response(null, { status: 400 });
    const saved = await db.from("wc_push_subscriptions").upsert({
      endpoint, keys: { p256dh, auth }, audience: body.audience, updated_at: new Date().toISOString(),
    }, { onConflict: "endpoint" });
    return new Response(null, { status: saved.error ? 503 : 204 });
  } catch {
    return new Response(null, { status: 503 });
  }
}
