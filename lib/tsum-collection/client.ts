"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { supabase } from "@/lib/supabase/client";
import type { Catalog } from "./catalog";
import { type Account, type Command, type ProgressCommand, applyProgress, emptyProgress, emptyWallet } from "./model";

export async function loadCatalog(): Promise<Catalog> {
  const [{ data, error }, native, images] = await Promise.all([
    supabase.rpc("tsum_catalog"), supabase.rpc("tsum_native_status"), supabase.rpc("tsum_image_records"),
  ]);
  if (error) throw error;
  return { ...data, ...(native.data ? { native: native.data } : {}), ...(images.data ? { images: images.data } : {}) };
}

function accountOf(data: Account): Account {
  return { ...data, wallet: data.wallet ?? emptyWallet };
}

function errorText(error: unknown) {
  const message = (error as { message?: string } | null)?.message;
  return message && /[ぁ-龯]/.test(message) ? message : "保存できませんでした。接続を確認して再試行してください。";
}

function readQueue(storage: string) {
  try {
    const pending: { order: number; command: ProgressCommand }[] = [];
    for (let i = 0; i < localStorage.length; i++) {
      const key = localStorage.key(i);
      if (!key?.startsWith(storage)) continue;
      const value = JSON.parse(localStorage.getItem(key) || "null");
      if (!value?.command?.id || !Number.isFinite(value.order)) continue;
      pending.push(value);
    }
    pending.sort((a, b) => a.order - b.order);
    return { queue: pending.map(item => item.command), order: pending.at(-1)?.order ?? 0, warning: "" };
  } catch {
    return { queue: [], order: 0, warning: "端末に保管した未送信操作を読み取れませんでした。サーバーの保存内容を表示します。" };
  }
}

export function useCollection(userId: string) {
  const storage = `tsum-collection:queue:v2:${userId}:`;
  const [initial] = useState(() => readQueue(storage));
  const [queue, setQueue] = useState(initial.queue);
  const [failed, setFailed] = useState("");
  const [warning, setWarning] = useState(initial.warning);
  const [base, setBase] = useState<Account | null>(null);
  const [catalog, setCatalog] = useState<Catalog | null>(null);
  const [loading, setLoading] = useState(true);
  const [accessError, setAccessError] = useState("");
  const [busy, setBusy] = useState(false);
  const running = useRef(false);
  const queueRef = useRef(initial.queue);
  const localOrder = useRef(initial.order);

  const updateQueue = useCallback((next: ProgressCommand[]) => {
    const previous = queueRef.current;
    queueRef.current = next;
    setQueue(next);
    try {
      for (const command of previous) {
        if (!next.some(item => item.id === command.id)) localStorage.removeItem(storage + command.id);
      }
      for (const command of next) {
        if (previous.some(item => item.id === command.id)) continue;
        localOrder.current = Math.max(localOrder.current + 1, Date.now() * 1000);
        localStorage.setItem(storage + command.id, JSON.stringify({ order: localOrder.current, command }));
      }
    } catch {
      setWarning("端末に未送信の操作を保管できません。保存が終わるまでこのページを開いておいてください。");
    }
  }, [storage]);

  const accept = useCallback((account: Account) => {
    setBase(current => current && current.revision > account.revision ? current : accountOf(account));
  }, []);

  const reload = useCallback(async (includeCatalog = false) => {
    try {
      const { data, error } = await supabase.rpc("tsum_state");
      if (error) {
        if (error.code === "42501") {
          setBase(null);
          setCatalog(null);
        }
        throw error;
      }
      const nextCatalog = includeCatalog ? await loadCatalog() : null;
      if (nextCatalog) setCatalog(nextCatalog);
      accept(data);
      setAccessError("");
    } catch (error) {
      const code = (error as { code?: string } | null)?.code;
      setAccessError(code === "42501" ? "このアカウントはツムツム管理に登録されていません。"
        : "ツムツム管理のデータに接続できません。接続または専用テーブルの設定をご確認ください。");
    } finally {
      setLoading(false);
    }
  }, [accept]);

  useEffect(() => {
    const initialLoad = window.setTimeout(() => void reload(true), 0);
    const sync = (includeCatalog: boolean) => {
      if (document.visibilityState === "visible" && !running.current && queueRef.current.length === 0) void reload(includeCatalog);
    };
    const onFocus = () => sync(true);
    window.addEventListener("focus", onFocus);
    window.addEventListener("online", onFocus);
    const interval = window.setInterval(() => sync(false), 30000);
    return () => {
      window.clearTimeout(initialLoad);
      window.removeEventListener("focus", onFocus);
      window.removeEventListener("online", onFocus);
      window.clearInterval(interval);
    };
  }, [reload]);

  useEffect(() => {
    if (!base || !queue.length || failed || running.current) return;
    running.current = true;
    void (async () => {
      while (queueRef.current.length) {
        const first = queueRef.current[0];
        try {
          const { data, error } = await supabase.rpc("tsum_save", { command: { ...first, expected_user: userId } });
          if (error) throw error;
          accept(data);
          updateQueue(queueRef.current.filter(item => item.id !== first.id));
        } catch (error) {
          setFailed(errorText(error));
          break;
        }
      }
    })().finally(() => { running.current = false; });
  }, [accept, base, failed, queue, updateQueue, userId]);

  useEffect(() => {
    if (!queue.length) return;
    const protect = (event: BeforeUnloadEvent) => { event.preventDefault(); event.returnValue = ""; };
    window.addEventListener("beforeunload", protect);
    return () => window.removeEventListener("beforeunload", protect);
  }, [queue.length]);

  const map = useMemo(() => new Map(catalog?.rows.map(tsum => [tsum.id, tsum])), [catalog]);

  const account = useMemo(() => {
    if (!base) return null;
    if (!queue.length) return base;
    const progress = { ...base.progress };
    for (const command of queue) {
      const tsum = map.get(command.tsum_id);
      if (tsum) progress[tsum.id] = applyProgress(tsum, progress[tsum.id] ?? emptyProgress, command.change);
    }
    return { ...base, progress };
  }, [base, map, queue]);

  function enqueue(command: ProgressCommand) {
    updateQueue([...queueRef.current, command]);
  }

  async function save(command: Command) {
    if (running.current || queueRef.current.length) throw new Error("育成記録の同期が終わってから保存してください。");
    running.current = true;
    setBusy(true);
    try {
      const { data, error } = await supabase.rpc("tsum_save", { command: { ...command, expected_user: userId } });
      if (error) {
        if (error.code === "40001" || error.code === "P0001") await reload();
        throw new Error(errorText(error));
      }
      accept(data);
      return data as Account;
    } finally {
      running.current = false;
      setBusy(false);
    }
  }

  async function refreshCatalog() { setCatalog(await loadCatalog()); }

  function discardFailed() {
    if (!failed) return;
    updateQueue(queueRef.current.slice(1));
    setFailed("");
    void reload();
  }

  return { account, catalog, map, loading, accessError, busy, failed, warning, pending: queue.length,
    save, enqueue, reload, refreshCatalog, retry: () => setFailed(""), discardFailed };
}
