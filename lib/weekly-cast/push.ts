import { createHmac, timingSafeEqual } from "node:crypto";
import type { SupabaseClient } from "@supabase/supabase-js";
import { generateVAPIDKeys, sendNotification, WebPushError, type PushSubscription } from "web-push";

export function isPushEndpoint(endpoint: string) {
  try {
    const u = new URL(endpoint);
    const known = ["web.push.apple.com", "fcm.googleapis.com", "updates.push.services.mozilla.com",
      "push.services.mozilla.com", "notify.windows.com"];
    return u.protocol === "https:" && !u.port && !u.username && !u.password && !u.hash &&
      known.some((host) => u.hostname === host || u.hostname.endsWith("." + host));
  } catch {
    return false;
  }
}

export async function pushConfig(db: SupabaseClient) {
  const existing = await db.from("wc_push_config").select("public_key,private_key").maybeSingle();
  if (existing.error) throw new Error("プッシュ通知の鍵を取得できません");
  if (existing.data) return existing.data;
  const keys = generateVAPIDKeys();
  const saved = await db.from("wc_push_config").upsert({
    singleton: true, public_key: keys.publicKey, private_key: keys.privateKey,
  }, { onConflict: "singleton", ignoreDuplicates: true });
  if (saved.error) throw new Error("プッシュ通知の鍵を初期化できません");
  const stored = await db.from("wc_push_config").select("public_key,private_key").single();
  if (stored.error) throw new Error("プッシュ通知の鍵を取得できません");
  return stored.data;
}

export function sendCastPush(
  subscription: PushSubscription,
  config: { public_key: string; private_key: string },
  payload: { title: string; body: string; id?: string; testId?: string; receipt?: PushReceipt },
  transport = sendNotification,
) {
  if (!isPushEndpoint(subscription.endpoint)) throw new Error("通知先が無効です");
  return transport(subscription, JSON.stringify(payload), {
    vapidDetails: {
      subject: "https://musical-quiz-delta.vercel.app/cast/weekly",
      publicKey: config.public_key, privateKey: config.private_key,
    },
    TTL: 86400, timeout: 8000, urgency: "normal",
    ...(payload.id && { topic: payload.id.replaceAll("-", "") }),
  });
}

export async function flushCastPush(db: SupabaseClient, send = sendCastPush) {
  const config = await pushConfig(db);
  let sent = 0;
  let failed = 0;
  // Claim each delivery once before contacting the gateway. A timeout can mean
  // the gateway already accepted it, so repeated runs do not resend it.
  for (let i = 0; i < 60; i++) {
    const claimed = await db.rpc("wc_claim_push").maybeSingle<{
      alert_id: string; subscription_id: string; work: string; kind: string;
      endpoint: string; keys: PushSubscription["keys"];
    }>();
    if (claimed.error) throw new Error("通知キューを取得できません");
    const delivery = claimed.data;
    if (!delivery) break;
    let outcome = "sent";
    let stopGateway = false;
    let diagnostics: Record<string, unknown>;
    try {
      const response = await send(delivery, config, {
        id: delivery.alert_id,
        receipt: makePushReceipt(delivery.alert_id, delivery.subscription_id, config.private_key),
        title: delivery.work.slice(0, 100),
        body: delivery.kind === "actual" ? "前日キャストの掲載内容が更新されました" : "週間予定キャストに変更があります",
      });
      diagnostics = { gateway_status: response.statusCode, accepted_at: new Date().toISOString() };
      sent++;
    } catch (e) {
      outcome = "failed";
      failed++;
      diagnostics = pushFailure(e);
      stopGateway = e instanceof WebPushError && [401,403,429,503].includes(e.statusCode);
      // Soft-disable invalid endpoints: cascade deletion would erase the audit.
      if (e instanceof WebPushError && [404, 410].includes(e.statusCode)) {
        const stopped = await db.from("wc_push_subscriptions")
          .update({ disabled_at: new Date().toISOString() }).eq("id", delivery.subscription_id);
        if (stopped.error) throw new Error("失効した通知先を停止できません");
      }
    }
    const saved = await db.from("wc_push_deliveries").update({ outcome, ...diagnostics })
      .eq("alert_id", delivery.alert_id).eq("subscription_id", delivery.subscription_id);
    if (saved.error) throw new Error("配信結果を保存できません");
    if (stopGateway) break;
  }
  console.log(`Web Push: ゲートウェイ受付 ${sent}、失敗 ${failed}（端末表示は受信記録で確認）`);
}

export type PushReceipt = { alertId: string; subscriptionId: string; token: string };
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
export function makePushReceipt(alertId: string, subscriptionId: string, key: string): PushReceipt {
  const token = createHmac("sha256",key).update("cast-receipt-v1:"+alertId+":"+subscriptionId).digest("hex");
  return { alertId, subscriptionId, token };
}
export function validPushReceipt(value: unknown, key: string): value is PushReceipt {
  if(!value || typeof value!=="object") return false;
  const r=value as PushReceipt;
  if(typeof r.alertId!=="string" || !uuid.test(r.alertId) ||
    typeof r.subscriptionId!=="string" || !uuid.test(r.subscriptionId) ||
    typeof r.token!=="string" || !/^[a-f0-9]{64}$/.test(r.token)) return false;
  const expected=makePushReceipt(r.alertId,r.subscriptionId,key);
  return timingSafeEqual(Buffer.from(expected.token,"hex"),Buffer.from(r.token,"hex"));
}
export function pushFailure(error: unknown) {
  if(error instanceof WebPushError) {
    let reason="";
    try {
      const parsed=JSON.parse(error.body);
      if(typeof parsed.reason==="string" && /^[a-zA-Z0-9_. -]{1,100}$/.test(parsed.reason))
        reason=parsed.reason;
    }catch { /* Never store arbitrary gateway bodies, URLs or credentials. */ }
    const retry=String(error.headers?.["retry-after"]??"");
    return {
      gateway_status:error.statusCode,
      error_code:reason || "HTTP_"+error.statusCode,
      error_detail:"Push gateway returned HTTP "+error.statusCode+(reason?": "+reason:""),
      retry_after:/^(?:\\d{1,6}|[a-zA-Z0-9,: -]{1,64})$/.test(retry)?retry:null,
    };
  }
  const code=error && typeof error==="object" && "code" in error ? String(error.code):"";
  const safe=/^[A-Z][A-Z0-9_]{1,63}$/.test(code)?code:"TRANSPORT_ERROR";
  return {gateway_status:null,error_code:safe,error_detail:"Transport failure; gateway acceptance is unknown. Automatic resend suppressed.",retry_after:null};
}

export async function unconfirmedCastPushCount(db: SupabaseClient) {
  const cutoff = new Date(Date.now() - 15 * 60_000).toISOString();
  const result = await db.from("wc_push_deliveries").select("alert_id", {count:"exact",head:true})
    .is("displayed_at",null).not("accepted_at","is",null).lte("accepted_at",cutoff);
  if (result.error) throw new Error("通知の表示状況を確認できません");
  return result.count ?? 0;
}
