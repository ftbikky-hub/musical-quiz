export const CAST_WORKER_VERSION = "2026-12-20.1";

export function applicationKey(value: string) {
  return Uint8Array.from(atob(value.replaceAll("-", "+").replaceAll("_", "/").padEnd(88, "=")), c => c.charCodeAt(0));
}
export function sameKey(existing: ArrayBuffer | null, expected: Uint8Array) {
  if (!existing) return false;
  const bytes = new Uint8Array(existing);
  return bytes.length === expected.length && bytes.every((v, i) => v === expected[i]);
}
export function deliveryState(d: {accepted_at: string | null; displayed_at: string | null; display_error: string | null; expires_at: string | null}, now = Date.now()) {
  if (d.displayed_at) return "displayed";
  if (d.display_error) return "display-failed";
  if (!d.accepted_at) return "not-accepted";
  if (d.expires_at && Date.parse(d.expires_at) <= now) return "expired-unconfirmed";
  return now - Date.parse(d.accepted_at) >= 15 * 60_000 ? "unconfirmed" : "waiting";
}
export async function pushRequest(body: object) {
  const response = await fetch("/cast/weekly/push", {
    method: "POST", headers: {"Content-Type":"application/json"}, body: JSON.stringify(body), cache: "no-store",
  });
  if (!response.ok) throw new Error(response.status === 403
    ? "所有者としてログインし直してください。" : "通知設定または配信に失敗しました。");
  return response;
}
function activeWorker(registration: ServiceWorkerRegistration): Promise<ServiceWorker> {
  if (registration.active && !registration.installing && !registration.waiting) return Promise.resolve(registration.active);
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => { cleanup(); reject(new Error("通知の更新が完了しません。再度ページを開いてください。")); }, 12000);
    const workers = [registration.installing, registration.waiting, registration.active].filter((w): w is ServiceWorker => Boolean(w));
    function cleanup() { clearTimeout(timer); workers.forEach(w => w.removeEventListener("statechange", check)); }
    function check() {
      if (registration.active?.state === "activated" && !registration.installing && !registration.waiting) {
        cleanup(); resolve(registration.active);
      }
    }
    workers.forEach(w => w.addEventListener("statechange", check)); check();
  });
}
export async function castRegistration() {
  if (!("serviceWorker" in navigator) || !("PushManager" in window) || !("Notification" in window))
    throw new Error("iPhoneではホーム画面に追加したアプリから通知を設定してください。");
  const registration = await navigator.serviceWorker.register("/cast-alerts-sw.js", {scope:"/cast/", updateViaCache:"none"});
  await registration.update();
  const worker = await activeWorker(registration);
  await new Promise<void>((resolve, reject) => {
    const channel = new MessageChannel();
    const timer = setTimeout(() => { channel.port1.close(); reject(new Error("古い通知処理が残っています。アプリを閉じて開き直してください。")); }, 5000);
    channel.port1.onmessage = event => {
      clearTimeout(timer); channel.port1.close();
      if (event.data?.version === CAST_WORKER_VERSION) resolve();
      else reject(new Error("通知処理の更新待ちです。アプリを閉じて開き直してください。"));
    };
    worker.postMessage({type:"CAST_PUSH_VERSION"}, [channel.port2]);
  });
  worker.postMessage({type:"FLUSH_CAST_RECEIPTS"});
  return registration;
}
export async function reconcileCastPush(publicKey: string) {
  const registration = await castRegistration();
  let subscription = await registration.pushManager.getSubscription();
  if (!subscription) return null;
  const saved = await (await pushRequest({action:"status", endpoint:subscription.endpoint})).json();
  // An explicit stop must not be silently reversed.
  if (!saved || Notification.permission !== "granted") return null;
  const key = applicationKey(publicKey);
  const previousEndpoint = subscription.endpoint;
  if (!sameKey(subscription.options.applicationServerKey, key)) {
    if (!await subscription.unsubscribe()) throw new Error("古い通知登録を更新できません。通知を登録し直してください。");
    subscription = await registration.pushManager.subscribe({userVisibleOnly:true, applicationServerKey:key});
  }
  // Renew the server copy from the actual browser subscription, preserving the audience.
  await pushRequest({...subscription.toJSON(), action:"subscribe", audience:saved.audience, previousEndpoint});
  const current = await (await pushRequest({action:"status",endpoint:subscription.endpoint})).json();
  return current ? {...current, endpoint:subscription.endpoint} : null;
}
