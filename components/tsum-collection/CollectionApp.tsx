"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { supabase } from "@/lib/supabase/client";
import { useCollection } from "@/lib/tsum-collection/client";
import { type ProgressEdit, type Tsum } from "@/lib/tsum-collection/model";
import { Dashboard } from "./Dashboard";
import { TsumList } from "./TsumList";
import { Gacha } from "./Gacha";
import { PlayLogs } from "./PlayLogs";
import { CatalogAdmin } from "./CatalogAdmin";
import styles from "./collection.module.css";

const tabs = { home: "ホーム", list: "ツム一覧", gacha: "ガチャ計画", coins: "コイン記録", catalog: "新ツム管理" } as const;
type Tab = keyof typeof tabs;

function tabFromLocation(): Tab {
  const hash = window.location.hash.slice(1);
  return Object.hasOwn(tabs, hash) ? hash as Tab : "home";
}

function Workspace({ userId }: { userId: string }) {
  const [tab, setTab] = useState(tabFromLocation);
  const [last, setLast] = useState<{ id: string; tsum: string; name: string } | null>(null);
  const [affected, setAffected] = useState("");
  const [signOutError, setSignOutError] = useState("");
  const work = useCollection(userId);
  const busy = work.busy || work.pending > 0;
  useEffect(() => {
    const onHashChange = () => setTab(tabFromLocation());
    window.addEventListener("hashchange", onHashChange);
    window.addEventListener("popstate", onHashChange);
    return () => { window.removeEventListener("hashchange", onHashChange); window.removeEventListener("popstate", onHashChange); };
  }, []);
  function open(next: Tab) {
    setTab(next);
    if (window.location.hash !== `#${next}`) window.history.pushState(null, "", `#${next}`);
    window.scrollTo(0, 0);
  }
  function change(tsum: Tsum, edit: ProgressEdit, hidden = false) {
    const id = crypto.randomUUID();
    work.enqueue({ kind: "progress", id, tsum_id: tsum.id, change: edit });
    setLast({ id, tsum: tsum.id, name: tsum.name });
    setAffected(hidden ? `${tsum.name}が現在の絞り込み条件から外れました。` : "");
  }
  function undo() {
    if (!last) return;
    work.enqueue({ kind: "progress", id: crypto.randomUUID(), tsum_id: last.tsum, change: { type: "undo", ref: last.id } });
    setAffected(`${last.name}の操作を取り消しています。`);
    setLast(null);
  }
  async function signOut() {
    if (busy) return;
    const { error } = await supabase.auth.signOut({ scope: "local" });
    if (error) setSignOutError("ログアウトできませんでした。");
  }
  return <>
    <div className={styles.navBar}>
      <nav aria-label="ツムツム管理メニュー" className={styles.navigation}>
        {Object.entries(tabs).map(([id, name]) => <a key={id} href={`#${id}`} aria-current={id === tab ? "page" : undefined}
          onClick={event => { event.preventDefault(); open(id as Tab); }}>{name}</a>)}
      </nav>
      <button onClick={() => void signOut()} disabled={busy}>ログアウト</button>
    </div>
    <main id="collection-main" className={styles.content}>
      {signOutError && <p className={styles.notice} role="alert">{signOutError}</p>}
      {work.warning && <p className={styles.notice} role="alert">{work.warning}</p>}
      {work.failed ? <div className={styles.notice} role="alert">
        <span>{work.failed} 未送信 {work.pending} 件</span>
        <div className={styles.actions}><button onClick={work.retry}>同期を再試行</button>
          <button onClick={() => {
            if (window.confirm("先頭の未送信操作を取り消しますか？")) { work.discardFailed(); setLast(null); setAffected(""); }
          }}>失敗した操作を取り消す</button></div>
      </div> : work.pending > 0 && <p className={styles.syncStatus} role="status">育成記録を同期中（{work.pending}件）</p>}
      {work.loading && <p role="status">ツムツム管理を読み込み中…</p>}
      {work.accessError && <div className={styles.notice} role="alert">
        <span>{work.accessError}</span><button onClick={() => void work.reload(true)}>再読み込み</button></div>}
      {work.account && work.catalog && <>
        {tab === "home" && <Dashboard account={work.account} catalog={work.catalog} save={work.save} busy={busy}
          openList={() => open("list")} openCatalog={() => open("catalog")} />}
        <div hidden={tab !== "list"}><TsumList rows={work.catalog.rows} account={work.account} userId={userId} onChange={change}
          imageRecords={work.catalog.images} undo={undo} undoLabel={last?.name ?? ""} affected={affected} /></div>
        {tab === "gacha" && <Gacha account={work.account} catalog={work.map} rows={work.catalog.rows} save={work.save} busy={busy} />}
        {tab === "coins" && <PlayLogs account={work.account} catalog={work.map} rows={work.catalog.rows} save={work.save} busy={busy} />}
        {tab === "catalog" && <CatalogAdmin account={work.account} catalog={work.catalog} save={work.save} busy={busy} refresh={work.refreshCatalog} />}
      </>}
    </main>
  </>;
}

export function CollectionApp() {
  const [user, setUser] = useState<string | null | undefined>(undefined);
  useEffect(() => {
    const { data } = supabase.auth.onAuthStateChange((_event, session) => { setUser(session?.user.id ?? null); });
    return () => data.subscription.unsubscribe();
  }, []);
  return <div className={styles.app}>
    <header className={styles.header}>
      <div className={styles.brand}><span className={styles.mark} aria-hidden="true"><i /><i /><i /></span>
        <div><span>TSUM COLLECTION</span><small>ツムツム管理</small></div>
      </div>
      <Link href="/" className={styles.return}>THEATRE NOTES へ戻る <span aria-hidden="true">↗</span></Link>
    </header>
    {user ? <Workspace key={user} userId={user} /> :
      <main id="collection-main" className={styles.content}>
        <section className={styles.login}>
          <p className={styles.kicker}>TSUM COLLECTION</p>
          <h1>ツムと育成記録を、ひとつに。</h1>
          <p>ツムの所持状況、常駐完売までの残りコイン、次のガチャ計画を管理できます。</p>
          {user === undefined ? <p role="status">ログイン状態を確認中…</p> :
            <Link className={styles.primary} href="/login?redirectTo=%2Ftsum-collection">本人アカウントでログイン</Link>}
        </section>
      </main>}
  </div>;
}
