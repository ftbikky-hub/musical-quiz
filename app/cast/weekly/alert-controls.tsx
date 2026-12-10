"use client";

import { useEffect, useState } from "react";
import styles from "./weekly.module.css";

async function pushRequest(body: object) {
  const response = await fetch("/cast/weekly/push", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  if (!response.ok) throw new Error(response.status === 403
    ? "所有者としてログインし直してください。"
    : "通知設定または配信に失敗しました。");
  return response;
}

export function PushSettings({ publicKey }: { publicKey: string }) {
  const [audience, setAudience] = useState("favorites");
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  const [enabled, setEnabled] = useState(false);

  useEffect(() => {
    let active = true;
    async function load() {
      try {
        const registration = await navigator.serviceWorker?.getRegistration();
        const subscription = await registration?.pushManager?.getSubscription();
        if (!subscription) return;
        const response = await pushRequest({ action: "status", endpoint: subscription.endpoint });
        const saved = await response.json();
        if (active && saved) {
          setAudience(saved.audience);
          setEnabled(true);
        }
      } catch {
        // The subscribe and test buttons report request errors to the owner.
      }
    }
    void load();
    return () => { active = false; };
  }, []);

  async function update(action: "subscribe" | "disable" | "test") {
    setBusy(true);
    setMessage("");
    try {
      if (!("serviceWorker" in navigator) || !("PushManager" in window) || !("Notification" in window))
        throw new Error("iPhoneではホーム画面に追加したアプリから通知を設定してください。");
      if (action === "subscribe" && await Notification.requestPermission() !== "granted")
        throw new Error("端末の設定で通知を許可してください。");
      await navigator.serviceWorker.register("/cast-alerts-sw.js", { scope: "/cast/" });
      const registration = await navigator.serviceWorker.ready;
      let subscription = await registration.pushManager.getSubscription();
      if (action === "subscribe") {
        const key = atob(publicKey.replaceAll("-", "+").replaceAll("_", "/").padEnd(88, "="));
        subscription ??= await registration.pushManager.subscribe({
          userVisibleOnly: true, applicationServerKey: Uint8Array.from(key, (c) => c.charCodeAt(0)),
        });
        await pushRequest({ ...subscription.toJSON(), action, audience });
        setEnabled(true);
        setMessage(audience === "all" ? "この端末で全作品の変更通知を受け取ります。" : "この端末でお気に入り俳優の変更通知を受け取ります。");
      } else if (subscription) {
        await pushRequest({ action, endpoint: subscription.endpoint });
        if (action === "disable") {
          await subscription.unsubscribe();
          setEnabled(false);
        }
        setMessage(action === "disable" ? "この端末の通知を停止しました。" : "テスト通知を送信しました。");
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
    </section>
  );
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
