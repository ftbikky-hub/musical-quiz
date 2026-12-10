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
  payload: { title: string; body: string; id?: string },
) {
  if (!isPushEndpoint(subscription.endpoint)) throw new Error("通知先が無効です");
  return sendNotification(subscription, JSON.stringify(payload), {
    vapidDetails: {
      subject: "https://musical-quiz-delta.vercel.app/cast/weekly",
      publicKey: config.public_key, privateKey: config.private_key,
    },
    TTL: 3600, timeout: 8000, urgency: "normal",
    ...(payload.id && { topic: payload.id.replaceAll("-", "") }),
  });
}

export async function flushCastPush(db: SupabaseClient) {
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
    try {
      await sendCastPush(delivery, config, {
        id: delivery.alert_id,
        title: delivery.work.slice(0, 100),
        body: delivery.kind === "actual" ? "前日キャストの掲載内容が更新されました" : "週間予定キャストに変更があります",
      });
      sent++;
    } catch (e) {
      outcome = "failed";
      failed++;
      if (e instanceof WebPushError && [404, 410].includes(e.statusCode)) {
        const removed = await db.from("wc_push_subscriptions").delete().eq("id", delivery.subscription_id);
        if (!removed.error) continue;
      }
    }
    const saved = await db.from("wc_push_deliveries").update({ outcome })
      .eq("alert_id", delivery.alert_id).eq("subscription_id", delivery.subscription_id);
    if (saved.error) throw new Error("配信結果を保存できません");
  }
  console.log(`Web Push: 送信 ${sent}、失敗 ${failed}`);
}
