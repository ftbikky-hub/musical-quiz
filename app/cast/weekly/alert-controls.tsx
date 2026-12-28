"use client";

import { useEffect, useState } from "react";
import styles from "./weekly.module.css";
import { applicationKey, castRegistration, deliveryState, pushRequest, reconcileCastPush, sameKey } from "./push-client";

type DeliveryAudit = {
  attempted_at: string | null; gateway_status: number | null;
  accepted_at: string | null; expires_at: string | null; display_error: string | null;
  error_code: string | null; received_at: string | null; displayed_at: string | null;
};
export function PushSettings({ publicKey }: { publicKey: string }) {
  const [audience, setAudience] = useState("favorites");
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  const [enabled, setEnabled] = useState(false);
  const [deviceId, setDeviceId] = useState("");
  const [deliveries, setDeliveries] = useState<DeliveryAudit[]>([]);

  useEffect(() => {
    let active = true;
    async function load() {
      try {
        const saved = await reconcileCastPush(publicKey);
        if (active && saved) {
          setAudience(saved.audience);
          setEnabled(true);
          setDeviceId(saved.id.slice(0,8));
          setDeliveries(saved.deliveries ?? []);
        }
      } catch (error) {
        if (active) setMessage(error instanceof Error ? error.message : "通知の接続を確認できません。");
      }
    }
    void load();
    return () => { active = false; };
  }, [publicKey]);

  async function update(action: "subscribe" | "disable" | "test") {
    setBusy(true);
    setMessage("");
    try {
      if (!("serviceWorker" in navigator) || !("PushManager" in window) || !("Notification" in window))
        throw new Error("iPhoneではホーム画面に追加したアプリから通知を設定してください。");
      if (action === "subscribe" && await Notification.requestPermission() !== "granted")
        throw new Error("端末の設定で通知を許可してください。");
      const registration = await castRegistration();
      let subscription = await registration.pushManager.getSubscription();
      if (action === "subscribe") {
        const key = applicationKey(publicKey);
        const previousEndpoint = subscription?.endpoint;
        if (subscription && !sameKey(subscription.options.applicationServerKey, key)) {
          if (!await subscription.unsubscribe()) throw new Error("古い通知登録を解除できません。");
          subscription = null;
        }
        subscription ??= await registration.pushManager.subscribe({
          userVisibleOnly: true, applicationServerKey: key,
        });
        await pushRequest({ ...subscription.toJSON(), action, audience, previousEndpoint });
        setEnabled(true);
        setMessage(audience === "all" ? "この端末で全作品の変更通知を受け取ります。" : "この端末でお気に入り俳優の変更通知を受け取ります。");
      } else if (subscription) {
        if (action === "test") {
          const testId = crypto.randomUUID();
          const result = new Promise<string>((resolve) => {
            const timer = setTimeout(() => { navigator.serviceWorker.removeEventListener("message", listener); resolve("30秒以内に端末表示処理を確認できませんでした。未配信・通信不通・表示設定を確認してください。"); }, 30000);
            function listener(event: MessageEvent) {
              if (event.data?.type !== "CAST_PUSH_TEST" || event.data.testId !== testId) return;
              clearTimeout(timer); navigator.serviceWorker.removeEventListener("message", listener);
              resolve(event.data.stage === "displayed" ? "端末の表示処理が完了しました。通知が実際に見えたことも確認してください。" : "端末で通知を表示できませんでした。iPhoneの通知設定を確認してください。");
            }
            navigator.serviceWorker.addEventListener("message", listener);
          });
          await pushRequest({action, endpoint: subscription.endpoint, testId});
          setMessage("通知サービス受付済み。端末の表示処理を最大30秒待っています。");
          setMessage(await result);
        } else {
          await pushRequest({ action, endpoint: subscription.endpoint });
        }
        if (action === "disable") {
          await subscription.unsubscribe();
          setEnabled(false);
        }
        if (action === "disable") setMessage("この端末の通知を停止しました。");
      } else {
        setMessage("この端末は通知を登録していません。");
      }
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "操作に失敗しました。");
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className={styles.card}>
      <h2>この端末の通知設定</h2>
      <p>iPhoneではSafariの共有メニューからホーム画面に追加し、追加したアプリで設定してください。</p>
      <div className={styles.bar}>
        <label>通知対象
          <select value={audience} onChange={(e) => setAudience(e.target.value)}>
            <option value="favorites">お気に入り俳優のみ</option>
            <option value="all">全作品の変更</option>
          </select>
        </label>
        <button disabled={busy} onClick={() => void update("subscribe")}>{enabled ? "通知対象を保存" : "通知を有効にする"}</button>
        <button disabled={busy || !enabled} onClick={() => void update("test")}>テスト通知</button>
        <button disabled={busy || !enabled} onClick={() => void update("disable")}>この端末の通知を停止</button>
      </div>
      <p role="status">{message}</p>
      {deviceId && <p>この端末の登録ID：{deviceId} ／ 端末受信の記録はページを開き直すと更新されます。</p>}
      <details><summary>最近の配信記録（この端末）</summary>
        <p>受付はApple等の通知サービスの応答です。表示処理完了はOSへの表示要求の成功を示し、実際に読まれたことを保証しません。旧通知には受信記録がありません。</p>
        {deliveries.length ? <ul>{deliveries.map((d,i)=><li key={i}>
          {d.attempted_at ? new Date(d.attempted_at).toLocaleString("ja-JP",{timeZone:"Asia/Tokyo"}):"未送信"}：
          {d.error_code ? "送信失敗 "+d.error_code : d.gateway_status ? "通知サービス受付 HTTP "+d.gateway_status : "旧記録（詳細未記録）"}
          {" ／ "}{d.received_at ? "端末受信あり":"端末受信未確認"}
          {" ／ "}{d.displayed_at ? "表示処理完了":"表示未確認"}
          {["unconfirmed","expired-unconfirmed","display-failed"].includes(deliveryState(d)) && " ／ 要確認：受付済みでも端末表示を確認できていません"}
        </li>)}</ul>:<p>配信記録はありません。</p>}
      </details>
    </section>
  );
}

export function PushMaintenance({publicKey}: {publicKey: string}) {
  const [warning, setWarning] = useState("");
  useEffect(() => {
    let active = true, running = false;
    async function sync() {
      if (running || document.visibilityState === "hidden") return;
      running = true;
      try {
        const saved = await reconcileCastPush(publicKey);
        if (active) setWarning(saved?.deliveries?.some((d: DeliveryAudit) =>
          ["unconfirmed","expired-unconfirmed","display-failed"].includes(deliveryState(d)))
          ? "通知サービス受付後、iPhoneでの表示を確認できていない通知があります。" : "");
      } catch (e) { if (active) setWarning(e instanceof Error ? e.message : "通知の接続を確認できません。"); }
      finally { running = false; }
    }
    void sync();
    document.addEventListener("visibilitychange", sync);
    return () => { active = false; document.removeEventListener("visibilitychange", sync); };
  }, [publicKey]);
  return warning ? <p role="status">{warning} <a href="/cast/weekly?tab=alerts&settings=1">通知設定で確認する →</a></p> : null;
}

export function PostDraft({ initial }: { initial: string }) {
  const [draft, setDraft] = useState(initial);
  const [message, setMessage] = useState("");
  return (
    <section className={styles.card}>
      <h2>X投稿用テキスト</h2>
      <label>投稿文
        <textarea className={styles.postDraft} rows={8} value={draft}
          onChange={(event) => { setDraft(event.target.value); setMessage(""); }} />
      </label>
      <div className={styles.bar}>
        <button onClick={async () => {
          try {
            await navigator.clipboard.writeText(draft);
            setMessage("コピーしました。");
          } catch {
            setMessage("コピーできませんでした。投稿文を選択してコピーしてください。");
          }
        }}>コピー</button>
        <a href={`https://x.com/intent/post?text=${encodeURIComponent(draft)}`}
          target="_blank" rel="noopener noreferrer">Xの投稿画面を開く ↗</a>
      </div>
      <p role="status">{message}</p>
    </section>
  );
}
