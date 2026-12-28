"use client";

import { useState } from "react";
import { supabase } from "@/lib/supabase/client";
import { type Catalog, parseCatalog, parseCsv } from "@/lib/tsum-collection/catalog";
import { type Account, type Progress, type Tsum, categories, csv, jpDate, maxCopies, numberLabel } from "@/lib/tsum-collection/model";
import { type Save, dateTime } from "./Dashboard";
import { download } from "./PlayLogs";
import { TsumPicker } from "./TsumPicker";
import styles from "./collection.module.css";

function comparable(row: Tsum) {
  const data = { ...row };
  delete data.updated_at;
  delete data.created_at;
  delete data.available_by;
  return JSON.stringify(data, Object.keys(data).sort());
}

const blank = { id: "", name: "", aliases: [], category: "unknown", release_date: null,
  collection_order: null, steps: null, display_rule: null, source_url: "", evidence: null, image_url: null, image_license: null };

function MasterImport({ catalog, readOnly, refresh }: { catalog: Catalog; readOnly: boolean; refresh: () => Promise<void> }) {
  const [paste, setPaste] = useState("");
  const [format, setFormat] = useState<"json" | "csv">("json");
  const [edit, setEdit] = useState("");
  const [review, setReview] = useState<{ row: Tsum; old: Tsum | undefined }[] | null>(null);
  const [message, setMessage] = useState("");
  const [working, setWorking] = useState(false);

  function loadEditor(row: Tsum | typeof blank) {
    setFormat("json");
    setPaste(JSON.stringify([JSON.parse(comparable(row as Tsum))], null, 2));
    setReview(null);
  }
  function preview() {
    setMessage("");
    try {
      const byId = new Map(catalog.rows.map(row => [row.id, row]));
      const rows = parseCatalog(paste, format).map(row => ({ row, old: byId.get(row.id) }));
      setReview(rows.filter(({ row, old }) => !old || comparable(row) !== comparable(old)));
    } catch (error) {
      setReview(null);
      setMessage(error instanceof Error ? error.message : "取り込み内容を確認してください。");
    }
  }
  async function apply() {
    if (!review?.length) return;
    setWorking(true);
    const id = crypto.randomUUID();
    try {
      const { data, error } = await supabase.rpc("tsum_import", {
        run_id: id, source: "手動取り込み", reviewed: true,
        entries: review.map(({ row, old }) => ({ ...row, expected: old?.updated_at ?? null })),
      });
      if (error) throw new Error(error.message);
      setReview(null);
      await refresh();
      setMessage(`追加 ${data.added} 件 ／ 変更 ${data.changed} 件 ／ 確認待ち ${data.held} 件`);
    } catch (error) {
      const text = error instanceof Error ? error.message : "取り込みに失敗しました。";
      await supabase.rpc("tsum_sync_failure", { run_id: id, source: "手動取り込み", message: text });
      await refresh().catch(() => undefined);
      setMessage(text);
    } finally { setWorking(false); }
  }
  return <section className={styles.panel}>
    <h2>ツムマスタの取り込み</h2>
    <p className={styles.muted}>安定したIDと、情報を確認した出典URLを指定してください。育成必要数・％規則の未確認値は null で登録できます。</p>
    <div className={styles.actions}>
      <TsumPicker label="修正するツム" rows={catalog.rows} value={edit} onChange={id => {
        setEdit(id); const row = catalog.rows.find(item => item.id === id); if (row) loadEditor(row);
      }} />
      <button type="button" onClick={() => { setEdit(""); loadEditor(blank); }}>新規入力のひな形</button>
      <button type="button" disabled={!catalog.rows.length} onClick={() => download("tsum-master.json",
        JSON.stringify(catalog.rows.map(row => JSON.parse(comparable(row))), null, 2), "application/json")}>マスタを出力</button>
    </div>
    <div className={styles.actions}>
      <label>形式<select value={format} onChange={e => { setFormat(e.target.value as "json" | "csv"); setReview(null); }}>
        <option value="json">JSON</option><option value="csv">CSV</option>
      </select></label>
      <label>マスタファイル<input type="file" accept=".json,.csv,application/json,text/csv" onChange={async e => {
        const file = e.target.files?.[0];
        if (!file) return;
        if (file.size > 4_000_000) { setMessage("ファイルは4MBまでです。"); return; }
        setFormat(file.name.toLowerCase().endsWith(".csv") ? "csv" : "json");
        setReview(null); setPaste(await file.text()); setMessage("");
      }} /></label>
    </div>
    <label>取り込み内容<textarea value={paste} onChange={e => { setPaste(e.target.value); setReview(null); }} rows={7} spellCheck={false} /></label>
    <div className={styles.actions}><button type="button" onClick={preview} disabled={!paste.trim()}>差分を確認</button><span role="status">{message}</span></div>
    {review && <div className={styles.result}>
      <h3>適用前の確認</h3>
      <p>追加 {review.filter(item => !item.old).length} 件 ／ 更新候補 {review.filter(item => item.old).length} 件</p>
      {review.length > 0 && <ul className={styles.reviewList}>{review.map(({ row, old }) => <li key={row.id}>
        <details><summary>{old ? "更新" : "追加"} · {row.name}（{row.id}）</summary>
          <pre>{old ? `変更前\n${JSON.stringify(JSON.parse(comparable(old)), null, 2)}\n\n` : ""}{`取り込み値\n${JSON.stringify(row, null, 2)}`}</pre>
        </details>
      </li>)}</ul>}
      <button type="button" className={styles.primary} disabled={working || readOnly || !review.length} onClick={() => void apply()}>この差分を適用</button>
    </div>}
  </section>;
}

function Backup({ account, catalog, readOnly, save }: { account: Account; catalog: Catalog; readOnly: boolean; save: Save }) {
  const [backup, setBackup] = useState<{ value: Account; format: "json" | "csv" } | null>(null);
  const [message, setMessage] = useState("");
  async function choose(file: File | undefined) {
    if (!file) return;
    setBackup(null);
    setMessage("");
    try {
      if (file.size > 2_900_000) throw new Error("バックアップは2.9MBまでです。");
      const content = await file.text();
      if (file.name.toLowerCase().endsWith(".csv")) {
        const rows = parseCsv(content.replace(/^\uFEFF/, ""));
        const byId = new Map(catalog.rows.map(row => [row.id, row]));
        const seen = new Set<string>();
        const progress: Account["progress"] = { ...account.progress };
        function numeric(value: string, maximum: number, minimum = 0) {
          const number = Number(value);
          if (!/^\d+$/.test(value) || !Number.isInteger(number) || number < minimum || number > maximum) {
            throw new Error("育成状況CSVの体数・チケット数を確認してください。");
          }
          return number;
        }
        for (const row of rows) {
          if (seen.has(row.id)) throw new Error(`育成状況CSVのIDが重複しています（${row.id}）。`);
          const tsum = byId.get(row.id);
          if (!tsum) throw new Error(`マスタに存在しないIDです（${row.id ?? "IDなし"}）。`);
          const cap = maxCopies(tsum.steps) ?? 1;
          const entry: Progress = {
            copies: row["育成換算体数"] === "" ? null : numeric(row["育成換算体数"], cap),
            target: row["目標体数"] === "" ? null : numeric(row["目標体数"], cap, 1),
            tickets: numeric(row["予定チケット"], 1_000_000),
            favorite: row["お気に入り"] === "true",
          };
          if (!["true", "false"].includes(row["お気に入り"])) throw new Error("お気に入りの値を確認してください。");
          seen.add(row.id);
          progress[row.id] = entry;
        }
        if (!seen.size) throw new Error("育成状況CSVに復元する行がありません。");
        setBackup({ value: { ...account, progress }, format: "csv" });
        setMessage(`育成状況 ${seen.size} 種を確認しました。記載のある行を置き換えます。`);
        return;
      }
      const data = JSON.parse(content);
      if (data?.schema !== 1 || !data.account || !data.account.wallet || !data.account.progress ||
        Array.isArray(data.account.progress) || !Array.isArray(data.account.plays) || !Array.isArray(data.account.plans)) {
        throw new Error("ツムツム管理のJSONまたは育成状況CSVを選択してください。");
      }
      const restored = data.account as Account;
      const valid = new Set(catalog.rows.map(row => row.id));
      const ids = new Set([...Object.keys(restored.progress),
        ...restored.plays.flatMap(play => play.tsum_id ? [play.tsum_id] : []),
        ...restored.plans.flatMap(plan => [plan.target, ...plan.members.map(item => item.id)])]);
      const missing = Array.from(ids).filter(id => !valid.has(id));
      if (missing.length) throw new Error(`照合できないマスタIDが ${missing.length} 件あります（${missing.slice(0, 5).join("、")}）。`);
      setBackup({ value: restored, format: "json" });
    } catch (error) { setMessage(error instanceof Error ? error.message : "バックアップを読み込めませんでした。"); }
  }
  async function restore() {
    if (!backup) return;
    if (backup.format === "csv" && backup.value.revision !== account.revision) {
      setBackup(null);
      setMessage("プレビュー後に更新がありました。最新の状態を確認してファイルを選び直してください。");
      return;
    }
    if (!window.confirm("表示した内容で個人データを復元しますか？")) return;
    try {
      await save({ kind: "restore", id: crypto.randomUUID(), value: backup.value, revision: account.revision });
      setBackup(null);
      setMessage("バックアップを復元しました。");
    } catch (error) { setMessage(error instanceof Error ? error.message : "復元できませんでした。"); }
  }
  return <section className={styles.panel}>
    <h2>個人データのバックアップ</h2>
    <div className={styles.actions}>
      <button disabled={readOnly} onClick={() => download(`tsum-collection-${jpDate()}.json`,
        JSON.stringify({ schema: 1, date: new Date().toISOString(), account }, null, 2), "application/json")}>復元用JSONを出力</button>
      <button disabled={readOnly} onClick={() => download("tsum-progress.csv", csv([
        ["id","ツム名","育成換算体数","お気に入り","目標体数","予定チケット"],
        ...catalog.rows.map(row => { const p = account.progress[row.id]; return [row.id, row.name, p?.copies ?? null, p?.favorite ?? false, p?.target ?? null, p?.tickets ?? 0]; }),
      ]), "text/csv;charset=utf-8")}>育成状況CSVを出力</button>
    </div>
    <label>復元するJSON・育成状況CSV<input type="file" accept=".json,.csv,application/json,text/csv" onChange={e => void choose(e.target.files?.[0])} /></label>
    {backup && <div className={styles.notice}><p>復元対象 · 育成 {Object.keys(backup.value.progress).length} 種 ／ 記録 {backup.value.plays.length} 件 ／ 計画 {backup.value.plans.length} 件</p>
      <button type="button" disabled={readOnly} onClick={() => void restore()}>バックアップから復元</button></div>}
    <span role="status">{message}</span>
  </section>;
}

export function CatalogAdmin({ catalog, account, busy, save, refresh }: {
  catalog: Catalog; account: Account; busy: boolean; save: Save; refresh: () => Promise<void>;
}) {
  const [status, setStatus] = useState("");
  const [syncing, setSyncing] = useState(false);
  const [filter, setFilter] = useState("unknown");
  const [page, setPage] = useState(1);
  const latest = catalog.native?.latest;
  const traces = new Map(catalog.native?.traces.map(row => [row.id, row]));
  const images = new Map(catalog.images?.map(row => [row.id, row]));
  const imageCount = catalog.images?.filter(row => row.status === "stored").length ?? 0;
  const matches = catalog.rows.filter(row => filter === "all" || filter === "image-status" ||
    (filter === "unknown" ? row.steps === null || row.category === "unknown"
      : filter === "display" ? row.display_rule === null : images.get(row.id)?.status !== "stored"));
  const pages = Math.max(1, Math.ceil(matches.length / 36));
  const boundedPage = Math.min(page, pages);
  async function sync() {
    setSyncing(true);
    setStatus("");
    try {
      const { data } = await supabase.auth.getSession();
      const token = data.session?.access_token;
      if (!token) throw new Error("ログインを確認してください。");
      const response = await fetch("/tsum-collection/sync", { method: "POST", headers: { Authorization: `Bearer ${token}` } });
      if (!response.ok) {
        const body = await response.json().catch(() => null);
        throw new Error(body?.error ?? body?.errors?.[0] ?? `取得に失敗しました (HTTP ${response.status})。`);
      }
      const run = await response.json();
      setStatus(`${run.status === "partial" ? "一部取得に失敗 · " : ""}追加 ${run.additions} 件 ／ 変更 ${run.changes} 件 ／ 確認待ち ${run.held + run.discrepancyCount} 件`);
    } catch (error) {
      setStatus(error instanceof Error ? error.message : "取得に失敗しました。");
    } finally {
      await refresh().catch(() => undefined);
      setSyncing(false);
    }
  }
  return <section className={styles.stack}>
    <div className={styles.sectionHead}><h1>新ツム管理</h1>
      <button disabled={syncing} onClick={() => void sync()}>{syncing ? "確認中…" : "公開資料を再取得"}</button></div>
    <p role="status">{status}</p>
    <section className={styles.panel}>
      <div className={styles.sectionHead}><h2>マスタの確認状況</h2>
        <label>表示<select value={filter} onChange={e => { setFilter(e.target.value); setPage(1); }}>
          <option value="unknown">育成数・分類の確認待ち</option><option value="display">進捗％の確認待ち</option>
          <option value="images">画像未登録</option><option value="image-status">画像取得状況</option><option value="all">すべて</option>
        </select></label>
      </div>
      <p>登録 {numberLabel(catalog.rows.length)} 種 ／ 育成数確認済み {numberLabel(catalog.rows.filter(row => row.steps !== null).length)} 種
        {" ／ "}画像登録 {numberLabel(imageCount)} 種</p>
      <ul className={styles.goalList}>{matches.slice((boundedPage - 1) * 36, boundedPage * 36).map(row => {
        const image = images.get(row.id);
        return <li key={row.id}>
        <strong>{row.name}</strong><span>{categories[row.category]}</span>
        <span>{row.release_date ?? (row.available_by ? `${row.available_by}時点で入手可（初登場日未確認）` : "登場日確認待ち")}</span>
        <span>{maxCopies(row.steps) ?? "—"} 体</span><span>SL上限 {(row.steps === null ? traces.get(row.id)?.skill_max ?? "—" : row.steps.length + 1)}</span>
        {traces.get(row.id)?.last_return && <span>直近の確認済み復活 {traces.get(row.id)?.last_return}</span>}<a href={row.source_url} target="_blank" rel="noreferrer">出典 ↗</a>
        {(filter === "images" || filter === "image-status") && <details>
          <summary>{image?.status === "stored" ? "画像取得済み" : image?.status === "failed" ? "画像取得失敗" :
            image?.status === "unavailable" ? "取得可能な画像なし" : "画像確認待ち"}</summary>
          {image?.reason && <p>{image.reason}</p>}
          {image?.basis && <p>{image.basis}</p>}
          {image && <p>確認日 {dateTime(image.checked_at)}</p>}
          {image?.source_page && <a href={image.source_page} target="_blank" rel="noreferrer">画像の出典 ↗</a>}
          {image?.terms && <> ／ <a href={image.terms} target="_blank" rel="noreferrer">利用条件 ↗</a></>}
        </details>}
      </li>;
      })}</ul>
      {matches.length > 36 && <div className={styles.pagination}><button disabled={boundedPage <= 1} onClick={() => setPage(boundedPage - 1)}>前へ</button>
        <span>{boundedPage} / {pages} ページ</span><button disabled={boundedPage >= pages} onClick={() => setPage(boundedPage + 1)}>次へ</button></div>}
    </section>
    <MasterImport catalog={catalog} readOnly={syncing} refresh={refresh} />
    <section className={styles.panel}>
      <h2>取得・適用履歴</h2>
      {latest && <div className={styles.result}>
        <h3>公開資料からの自動取得</h3>
        <p>{dateTime(latest.startedAt)} · {latest.status === "success" ? "成功" : latest.status === "partial" ? "一部取得に失敗" : "失敗"}
          {" ／ "}照合候補 {latest.observed} 種 ／ 復活検出 {latest.returns} 種</p>
        <p>初登場日 {latest.coverage.dated} 種 ／ SL上限 {latest.coverage.level} 種 ／ 複数出典 {latest.coverage.corroborated} 種</p>
        {latest.imageSync && <p>画像保存 {latest.imageSync.stored} 種 ／ 取得失敗 {latest.imageSync.failed} 種 ／ 画像なし {latest.imageSync.unavailable} 種</p>}
        <ul>{latest.sources.map(source => <li key={source.id}>{source.id} · {source.status === "ok" ? "取得済み" : source.status === "partial" ? "一部取得" : "失敗"} · {source.count}件
          {source.messages.map(message => <p key={message}>{message}</p>)}</li>)}</ul>
        {latest.errors.map(message => <p key={message}>{message}</p>)}
        {latest.discrepancies.length > 0 && <details><summary>資料間の差分（{latest.discrepancyCount}件）</summary>
          <ul>{latest.discrepancies.map(({ name, reason }, i) => <li key={`${name}-${i}`}>{name} · {reason}</li>)}</ul>
        </details>}
      </div>}
      {catalog.runs.length ? <ul className={styles.goalList}>{catalog.runs.map(run => <li key={run.id}>
        <strong>{dateTime(run.created_at)} · {run.source}</strong>
        <span>{run.status === "failed" ? `失敗 · ${run.error ?? ""}` :
          `追加 ${run.added} ／ 更新 ${run.changed} ／ 保留 ${run.held} ／ 差分なし ${run.skipped}`}</span>
      </li>)}</ul> : <p className={styles.muted}>取得履歴はまだありません。</p>}
      {catalog.candidates.length > 0 && <><h3>直近の差分（最大200件）</h3><ul className={styles.reviewList}>{catalog.candidates.map(candidate =>
        <li key={candidate.row_key}><details><summary>{candidate.status === "held" ? "保留" : candidate.status === "changed" ? "更新" : "追加"} · {candidate.after_value.name}</summary>
          {candidate.reason && <p>{candidate.reason}</p>}
          <pre>{candidate.before_value ? `変更前\n${JSON.stringify(candidate.before_value, null, 2)}\n\n` : ""}
            {`取得値\n${JSON.stringify(candidate.after_value, null, 2)}`}</pre>
        </details></li>)}</ul></>}
    </section>
    <Backup account={account} catalog={catalog} readOnly={busy} save={save} />
  </section>;
}
