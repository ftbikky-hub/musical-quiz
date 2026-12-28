"use client";

import { useState, type FormEvent } from "react";
import { type Account, type Command, type Tsum, acceptsSkillTickets, categories, collectionTotals, daysUntil, emptyProgress,
  numberLabel, skillLabel } from "@/lib/tsum-collection/model";
import type { Catalog } from "@/lib/tsum-collection/catalog";
import styles from "./collection.module.css";

export type Save = (command: Command) => Promise<Account>;

export function dateTime(value?: string | null) {
  return value ? new Intl.DateTimeFormat("ja-JP", { dateStyle: "medium", timeStyle: "short", timeZone: "Asia/Tokyo" }).format(new Date(value)) : "—";
}

function WalletForm({ account, save, busy, message, setMessage }: {
  account: Account; save: Save; busy: boolean; message: string; setMessage: (value: string) => void;
}) {
  const wallet = account.wallet;
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    const optional = (key: string) => data.get(key) === "" ? null : Number(data.get(key));
    setMessage("");
    try {
      await save({ kind: "wallet", id: crypto.randomUUID(), revision: account.revision, value: {
        coins: optional("coins"), medals: optional("medals"), tickets: Number(data.get("tickets")),
        daily: Number(data.get("daily")), deadline: String(data.get("deadline") || "") || null,
        premium_price: Number(data.get("premium_price")),
      } });
      setMessage("残高と目標を保存しました。");
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "保存できませんでした。");
    }
  }
  return <form className={styles.form} onSubmit={submit}>
    <div className={styles.formGrid}>
      <label>コイン残高<input name="coins" type="number" min="0" max="1000000000000" defaultValue={wallet.coins ?? ""} /></label>
      <label>メダル残高<input name="medals" type="number" min="0" max="1000000000000" defaultValue={wallet.medals ?? ""} /></label>
      <label>スキルチケット<input name="tickets" type="number" min="0" max="1000000" defaultValue={wallet.tickets} required /></label>
      <label>1日の目標純増コイン<input name="daily" type="number" min="0" max="1000000000000" defaultValue={wallet.daily} required /></label>
      <label>完売の目標日<input name="deadline" type="date" defaultValue={wallet.deadline ?? ""} /></label>
      <label>通常プレミアムBOXの価格<input name="premium_price" type="number" min="1" max="1000000" defaultValue={wallet.premium_price} required /></label>
    </div>
    <div className={styles.actions}><button className={styles.primary} disabled={busy}>残高と目標を保存</button><span role="status">{message}</span></div>
  </form>;
}

export function Dashboard({ account, catalog, busy, save, openList, openCatalog }: {
  account: Account; catalog: Catalog; busy: boolean; save: Save; openList: () => void; openCatalog: () => void;
}) {
  const [walletMessage, setWalletMessage] = useState("");
  const rows = catalog.rows;
  const totals = collectionTotals(rows, account.progress);
  const permanent = collectionTotals(rows, account.progress, "permanent");
  const fromZero = collectionTotals(rows, {}, "permanent");
  const unclassified = rows.filter(row => row.category === "unknown").length;
  const wallet = account.wallet;
  const remaining = permanent.count - permanent.entered;
  const upperKnown = permanent.unknown === 0;
  const price = wallet.premium_price;
  const lowerCoins = permanent.lower * price;
  const upperCoins = upperKnown ? permanent.upper * price : null;
  const shortage = wallet.coins === null ? null : Math.max(0, lowerCoins - wallet.coins);
  const shortageUpper = wallet.coins === null || upperCoins === null ? null : Math.max(0, upperCoins - wallet.coins);
  const shortRange = (a: number | null, b: number | null) =>
    a === null ? "—" : b === null ? `${numberLabel(a)} 以上` : a === b ? numberLabel(a) : `${numberLabel(a)}〜${numberLabel(b)}`;
  const latest = catalog.runs[0];
  const lastSuccess = catalog.runs.find(run => run.status === "applied");
  const goals = rows.filter(tsum => account.progress[tsum.id]?.favorite || account.progress[tsum.id]?.target != null);
  const days = wallet.deadline ? daysUntil(wallet.deadline) : 0;
  const knownCoverage = rows.length > 0 && upperCoins !== null && upperCoins > 0 && wallet.coins !== null;
  const coverage = knownCoverage ? `${Math.min(100, Math.floor(wallet.coins! / upperCoins! * 100))}%` : "—";
  return <div className={styles.stack}>
    <section className={styles.hero}>
      <div>
        <p className={styles.kicker}>通常プレミアムBOX</p>
        <h1>常駐ツム完売まで</h1>
        {(unclassified > 0 || !upperKnown) && <p><strong>暫定集計</strong></p>}
        {permanent.count ? <><p className={styles.heroNumber}>{shortRange(lowerCoins, upperCoins)} <small>コイン</small></p>
          <p>登録済み分の換算 {numberLabel(lowerCoins)} コイン ／ 未入力 {numberLabel(remaining)} 種</p></> :
          <p className={styles.heroNumber}>集計待ち</p>}
        <p className={styles.heroNote}>常駐と確認できたツムを基準にした換算額です。開催中のBOXに限定ツムが混在する場合、実際の費用は変わります。</p>
      </div>
      <dl className={styles.heroStats}>
        <div><dt>残り育成体数</dt><dd>{permanent.count ? shortRange(permanent.lower, upperKnown ? permanent.upper : null) : "—"} <small>体</small></dd></div>
        <div><dt>常駐のスキルMAX</dt><dd>{numberLabel(permanent.maxed)} <small>/ {numberLabel(permanent.count)} 種</small></dd></div>
        <div><dt>全ツム未所持から</dt><dd>{permanent.count ? shortRange(fromZero.upper * price, upperKnown ? fromZero.upper * price : null) : "—"} <small>コイン</small></dd></div>
        <div><dt>保有コイン</dt><dd>{numberLabel(wallet.coins)}</dd></div>
      </dl>
    </section>
    {rows.length === 0 && <section className={styles.notice}><div><strong>ツムのマスタが未登録です。</strong><p>出典付きのマスタを取り込むと一覧入力と常駐集計を始められます。</p></div><button onClick={openCatalog}>新ツム管理へ</button></section>}
    {(permanent.unknown > 0 || unclassified > 0) && <p className={styles.notice}>
      {unclassified > 0 && `分類確認待ち ${numberLabel(unclassified)} 種は集計対象外です。`}
      {permanent.unknown > 0 && `常駐 ${numberLabel(permanent.unknown)} 種は育成数確認待ちです。表示額は確認済み分の下限です。`}
    </p>}
    <div className={styles.twoCols}>
      <section className={styles.panel}>
        <h2>資金と目標</h2>
        <p className={styles.muted}>残高更新 {dateTime(wallet.updated_at)}</p>
        <dl className={styles.metrics}>
          <div><dt>コイン不足額</dt><dd>{permanent.count ? shortRange(shortage, shortageUpper) : "—"}</dd></div>
          <div><dt>保有コインでまかなえる割合</dt><dd>{coverage}</dd></div>
          <div><dt>目標ペースでの必要日数</dt><dd>{permanent.count && wallet.daily ? shortRange(
            shortage === null ? null : Math.ceil(shortage / wallet.daily), shortageUpper === null ? null : Math.ceil(shortageUpper / wallet.daily)) : "—"}</dd></div>
          <div><dt>期限までの1日必要額</dt><dd>{permanent.count && days ? shortRange(
            shortage === null ? null : Math.ceil(shortage / days), shortageUpper === null ? null : Math.ceil(shortageUpper / days)) : "—"}</dd></div>
        </dl>
        <WalletForm key={`${wallet.updated_at}-${wallet.coins}`} account={account} save={save} busy={busy} message={walletMessage} setMessage={setWalletMessage} />
      </section>
      <section className={styles.panel}>
        <div className={styles.sectionHead}><h2>コレクション進捗</h2><button onClick={openList}>ツム一覧へ</button></div>
        <p className={styles.muted}>入力済み {numberLabel(totals.entered)} / {numberLabel(totals.count)} 種
          {totals.count > 0 && ` (${Math.round(totals.entered / totals.count * 100)}%)`}
          {" ／ "}未入力 {numberLabel(totals.count - totals.entered)} 種{" ／ "}育成数確認待ち {numberLabel(totals.unknown)} 種</p>
        <ul className={styles.categoryProgress}>{Object.entries(categories).map(([key, label]) => {
          const group = collectionTotals(rows, account.progress, key as Tsum["category"]);
          return <li key={key}><span>{label}</span><span>{numberLabel(group.maxed)} / {numberLabel(group.count)} 種 MAX</span>
            <progress max={Math.max(1, group.count)} value={group.maxed} aria-label={`${label}のスキルMAX`} /></li>;
        })}</ul>
        <p className={styles.muted}>BOX＋はメダルで管理します。</p>
      </section>
    </div>
    <section className={styles.panel}>
      <h2>お気に入り・育成目標</h2>
      {goals.length === 0 ? <p className={styles.muted}>一覧の「詳細」からお気に入りと育成目標を設定できます。</p> :
        <ul className={styles.goalList}>{goals.map(tsum => {
          const progress = account.progress[tsum.id] ?? emptyProgress;
          return <li key={tsum.id}><strong>{tsum.name}</strong><span>{skillLabel(tsum, progress.copies)}</span>
            {progress.target !== null && <span>目標 {skillLabel(tsum, progress.target)} ・ 残り {progress.copies === null ? "—" : numberLabel(Math.max(0, progress.target - progress.copies))} 体</span>}
            {progress.tickets > 0 && acceptsSkillTickets(tsum) && <span>チケット使用予定 {numberLabel(progress.tickets)} 枚</span>}
          </li>;
        })}</ul>}
    </section>
    <section className={styles.notice}><div><strong>マスタ更新</strong><p>最終成功 {dateTime(lastSuccess?.created_at)}
      {latest?.status === "failed" && ` ／ 最新の取得に失敗 · ${latest.error ?? ""}`}
      {latest?.held ? ` ／ 確認待ち ${numberLabel(latest.held)} 件` : ""}</p></div><button onClick={openCatalog}>更新履歴を確認</button>
    </section>
  </div>;
}
