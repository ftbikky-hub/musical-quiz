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
    if (raw.length > 8192) return new Response(null, { status: 400 });
    const body = JSON.parse(raw);
    const endpoint = body?.endpoint;
    if (typeof endpoint !== "string" || endpoint.length > 2048 || !isPushEndpoint(endpoint))
      return new Response(null, { status: 400 });

    if (body.action === "status") {
      const saved = await db.from("wc_push_subscriptions").select("id,audience,disabled_at").eq("endpoint", endpoint).maybeSingle();
      if(saved.error) return new Response(null,{status:503});
      if(!saved.data || saved.data.disabled_at)return Response.json(null);
      const deliveries=await db.from("wc_push_deliveries")
        .select("attempted_at,outcome,gateway_status,error_code,error_detail,accepted_at,expires_at,received_at,displayed_at,display_error")
        .eq("subscription_id",saved.data.id).order("attempted_at",{ascending:false,nullsFirst:false}).limit(5);
      if(deliveries.error)return new Response(null,{status:503});
      await db.from("wc_push_subscriptions").update({last_seen_at:new Date().toISOString()}).eq("id",saved.data.id);
      return Response.json({...saved.data,deliveries:deliveries.data},{headers:{"Cache-Control":"no-store"}});
    }
    if (body.action === "disable") {
      const result = await db.from("wc_push_subscriptions").update({disabled_at:new Date().toISOString()}).eq("endpoint", endpoint);
      return new Response(null, { status: result.error ? 503 : 204 });
    }
    if (body.action === "test") {
      const saved = await db.from("wc_push_subscriptions").select("endpoint,keys").eq("endpoint", endpoint).is("disabled_at",null).maybeSingle();
      if (saved.error) return new Response(null, { status: 503 });
      if (!saved.data) return new Response(null, { status: 404 });
      if (typeof body.testId !== "string" || !/^[a-f0-9-]{36}$/.test(body.testId)) return new Response(null, {status:400});
      await sendCastPush(saved.data, await pushConfig(db), {
        testId: body.testId,
        title: "キャスト変更通知", body: "通知サービスへの送信テストです。端末に表示されたことを確認してください。",
      });
      return new Response(null, { status: 204 });
    }
    const { p256dh, auth } = body.keys ?? {};
    if (body.action !== "subscribe" || !["all", "favorites"].includes(body.audience) ||
        typeof p256dh !== "string" || !/^[\w-]{87}$/.test(p256dh) ||
        typeof auth !== "string" || !/^[\w-]{22}$/.test(auth))
      return new Response(null, { status: 400 });
    const previousEndpoint = body.previousEndpoint;
    if (previousEndpoint !== undefined && (typeof previousEndpoint !== "string" || previousEndpoint.length > 2048 || !isPushEndpoint(previousEndpoint))) return new Response(null, {status:400});
    const saved = await db.from("wc_push_subscriptions").upsert({
      endpoint, keys: { p256dh, auth }, audience: body.audience, updated_at: new Date().toISOString(),
      disabled_at:null,last_seen_at:new Date().toISOString(),
    }, { onConflict: "endpoint" });
    if (saved.error) return new Response(null, {status:503});
    if (previousEndpoint && previousEndpoint !== endpoint) {
      const old = await db.from("wc_push_subscriptions").update({disabled_at:new Date().toISOString()}).eq("endpoint",previousEndpoint);
      if (old.error) return new Response(null, {status:503});
    }
    return new Response(null, {status:204});
  } catch {
    return new Response(null, { status: 503 });
  }
}
