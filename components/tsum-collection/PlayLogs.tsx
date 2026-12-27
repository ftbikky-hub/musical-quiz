"use client";

import { useState, type FormEvent } from "react";
import { type Account, type Play, type Tsum, csv, jpDate, numberLabel, playStats, skillLabel } from "@/lib/tsum-collection/model";
import { type Save } from "./Dashboard";
import { TsumPicker } from "./TsumPicker";
import styles from "./collection.module.css";

export function download(name: string, text: string, type: string) {
  const url = URL.createObjectURL(new Blob([text], { type }));
  const link = document.createElement("a");
  link.href = url;
  link.download = name;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function PlayForm({ play, account, rows, catalog, busy, save, done }: {
  play: Play | null; account: Account; rows: Tsum[]; catalog: Map<string, Tsum>;
  busy: boolean; save: Save; done: (message: string) => void;
}) {
  const [mode, setMode] = useState(play && (play.base !== null || play.after_bonus !== null) ? "detail" : "quick");
  const [tsum, setTsum] = useState(play?.tsum_id ?? "");
  const [skill, setSkill] = useState(play?.skill ?? "");
  const [error, setError] = useState("");
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError("");
    const data = new FormData(event.currentTarget);
    const optional = (key: string) => data.get(key) === "" || !data.has(key) ? null : Number(data.get(key));
    const base = mode === "detail" ? optional("base") : null;
    const bonus = mode === "detail" ? optional("after_bonus") : null;
    const cost = mode === "detail" ? optional("cost") : null;
    const seconds = Number(data.get("minutes")) * 60 + Number(data.get("seconds"));
    if (seconds < 1 || seconds > 86400) { setError("プレイ時間は1秒〜24時間で入力してください。"); return; }
    if (mode === "detail" && base === null && bonus === null) { setError("素コインまたは＋Coin後を入力してください。"); return; }
    const net = mode === "quick" ? Number(data.get("net")) : (bonus ?? base ?? 0) - (cost ?? 0);
    const value: Play = { id: play?.id ?? crypto.randomUUID(), date: String(data.get("date")), tsum_id: tsum || null,
      skill, seconds, plays: optional("plays"), net, base, after_bonus: bonus, cost, credit: data.has("credit") };
    try {
      await save({ kind: "play", id: crypto.randomUUID(), value, revision: account.revision });
      done("コイン記録を保存しました。");
    } catch (error) { setError(error instanceof Error ? error.message : "コイン記録を保存できませんでした。"); }
  }
  return <form className={styles.panel} onSubmit={submit}>
    <h2>{play ? "記録を編集" : "プレイを記録"}</h2>
    <div className={styles.formGrid}>
      <label>日付<input name="date" type="date" defaultValue={play?.date ?? jpDate()} required /></label>
      <TsumPicker rows={rows} label="使用ツム" value={tsum} onChange={id => {
        const info = catalog.get(id);
        const copies = account.progress[id]?.copies;
        setTsum(id); setSkill(info && copies ? skillLabel(info, copies) : "");
      }} />
      <label>プレイ時のSL・進捗<input name="skill" value={skill} maxLength={50} placeholder="例 SL5 45%" onChange={e => setSkill(e.target.value)} /></label>
      <div className={styles.picker}>
        <label>プレイ時間（分）<input name="minutes" type="number" min="0" max="1440" defaultValue={Math.floor((play?.seconds ?? 0) / 60)} required /></label>
        <label>プレイ時間（秒）<input name="seconds" type="number" min="0" max="59" defaultValue={(play?.seconds ?? 0) % 60} required /></label>
      </div>
      <label>プレイ回数（任意）<input name="plays" type="number" min="1" max="1000000" defaultValue={play?.plays ?? ""} /></label>
      <label>入力方法<select value={mode} onChange={e => setMode(e.target.value)}>
        <option value="quick">簡単入力</option><option value="detail">内訳を入力</option>
      </select></label>
      {mode === "quick" ? <label>純増コイン<input name="net" type="number" min="-1000000000" max="1000000000" defaultValue={play?.net ?? ""} required /></label> :
        <><label>素コイン<input name="base" type="number" min="0" max="1000000000" defaultValue={play?.base ?? ""} /></label>
          <label>＋Coin後<input name="after_bonus" type="number" min="0" max="1000000000" defaultValue={play?.after_bonus ?? ""} /></label>
          <label>アイテム消費<input name="cost" type="number" min="0" max="1000000000" defaultValue={play?.cost ?? ""} /></label></>}
    </div>
    <p className={styles.muted}>{mode === "detail" ? "＋Coin後（未入力の場合は素コイン）から、アイテム消費を1回引きます。" :
      "純増コインは、プレイ後に増えたコインから消費分を差し引いた額です。"}</p>
    <label className={styles.check}><input name="credit" type="checkbox" defaultChecked={play?.credit ?? false} />コイン残高に反映する</label>
    <div className={styles.actions}><button className={styles.primary} disabled={busy}>記録を保存</button>
      {play && <button type="button" onClick={() => done("")}>編集を閉じる</button>}
      <span role="alert">{error}</span>
    </div>
  </form>;
}

function periodKey(date: string, period: string) {
  if (period === "month") return date.slice(0, 7);
  if (period !== "week") return date;
  const weekday = new Date(date);
  weekday.setUTCDate(weekday.getUTCDate() - (weekday.getUTCDay() + 6) % 7);
  return weekday.toISOString().slice(0, 10);
}

function grouped(rows: Play[], key: (record: Play) => string) {
  const groups = new Map<string, Play[]>();
  for (const record of rows) {
    const label = key(record);
    const group = groups.get(label);
    if (group) group.push(record);
    else groups.set(label, [record]);
  }
  return Array.from(groups, ([label, records]) => ({ label, count: records.length, ...playStats(records) }));
}

export function PlayLogs({ account, rows, catalog, busy, save }: {
  account: Account; rows: Tsum[]; catalog: Map<string, Tsum>; busy: boolean; save: Save;
}) {
  const [edit, setEdit] = useState<Play | null>(null);
  const [formVersion, setFormVersion] = useState(0);
  const [message, setMessage] = useState("");
  const [period, setPeriod] = useState("week");
  const [groupSkill, setGroupSkill] = useState(true);
  const stats = playStats(account.plays);
  const trend = grouped(account.plays, play => periodKey(play.date, period)).sort((a, b) => b.label.localeCompare(a.label));
  const name = (id: string | null) => id === null ? "ツム未指定" : catalog.get(id)?.name ?? id;
  const byTsum = grouped(account.plays, play => `${name(play.tsum_id)}${groupSkill && play.skill ? ` · ${play.skill}` : ""}`)
    .sort((a, b) => (b.hourly ?? 0) - (a.hourly ?? 0));
  const rounded = (value: number | null) => numberLabel(value === null ? null : Math.round(value));
  function exportCsv() {
    download("tsum-play-logs.csv", csv([
      ["日付","ツムID","ツム名","SL・進捗","時間（秒）","プレイ回数","純増コイン","素コイン","＋Coin後","費用","残高反映"],
      ...account.plays.map(play => [play.date, play.tsum_id, name(play.tsum_id), play.skill, play.seconds, play.plays,
        play.net, play.base, play.after_bonus, play.cost, play.credit]),
    ]), "text/csv;charset=utf-8");
  }
  async function remove(record: Play) {
    if (!window.confirm(`${record.date}の記録を削除しますか？ 残高に反映済みの場合は反映分も戻します。`)) return;
    try {
      await save({ kind: "delete_play", id: crypto.randomUUID(), item: record.id, revision: account.revision });
      if (edit?.id === record.id) setEdit(null);
      setMessage("コイン記録を削除しました。");
    } catch (error) { setMessage(error instanceof Error ? error.message : "削除できませんでした。"); }
  }
  return <section className={styles.stack}>
    <div className={styles.sectionHead}><h1>コイン記録</h1><button onClick={exportCsv} disabled={!account.plays.length}>CSVを出力</button></div>
    <PlayForm key={edit?.id ?? formVersion} play={edit} account={account} rows={rows} catalog={catalog} busy={busy} save={save}
      done={text => { setEdit(null); setFormVersion(n => n + 1); setMessage(text); }} />
    <p role="status">{message}</p>
    <section className={styles.panel}>
      <h2>プレイ効率</h2>
      <dl className={styles.metrics}>
        <div><dt>記録件数</dt><dd>{numberLabel(account.plays.length)}</dd></div>
        <div><dt>純増コイン合計</dt><dd>{numberLabel(stats.total)}</dd></div>
        <div><dt>時給</dt><dd>{rounded(stats.hourly)}</dd></div>
        <div><dt>1プレイ平均</dt><dd>{rounded(stats.average)}</dd></div>
        <div><dt>最低 ／ 最高時給</dt><dd>{rounded(stats.min)} ／ {rounded(stats.max)}</dd></div>
        <div><dt>時給の中央値</dt><dd>{rounded(stats.median)}</dd></div>
      </dl>
      <div className={styles.twoCols}>
        <div><div className={styles.sectionHead}><h3>純増・時給の推移</h3>
          <select aria-label="集計期間" value={period} onChange={e => setPeriod(e.target.value)}>
            <option value="day">日別</option><option value="week">週別</option><option value="month">月別</option>
          </select></div>
          {trend.length ? <ul className={styles.goalList}>{trend.map(group => <li key={group.label}>
            <strong>{group.label}</strong><span>{numberLabel(group.total)} コイン</span><span>{rounded(group.hourly)} コイン/時</span>
          </li>)}</ul> : <p className={styles.muted}>プレイを記録すると推移を表示します。</p>}
        </div>
        <div><div className={styles.sectionHead}><h3>ツム別比較</h3>
          <label className={styles.check}><input type="checkbox" checked={groupSkill} onChange={e => setGroupSkill(e.target.checked)} />SL別</label></div>
          {byTsum.length ? <ul className={styles.goalList}>{byTsum.map(group => <li key={group.label}>
            <strong>{group.label}</strong><span>{rounded(group.hourly)} コイン/時</span>
            <span>{group.count} 件 ／ 中央値 {rounded(group.median)}</span>
          </li>)}</ul> : <p className={styles.muted}>プレイを記録すると比較できます。</p>}
        </div>
      </div>
    </section>
    <section className={styles.panel}><h2>保存済みの記録</h2>
      {account.plays.length ? <ul className={styles.goalList}>{account.plays.map(play => <li key={play.id}>
        <strong>{play.date} · {name(play.tsum_id)}</strong><span>{numberLabel(play.net)} コイン</span>
        <span>{Math.floor(play.seconds / 60)} 分 {play.seconds % 60} 秒 {play.credit && "／ 残高反映済"}</span>
        <div className={styles.actions}><button onClick={() => { setEdit(play); window.scrollTo({ top: 0, behavior: "smooth" }); }}>編集</button>
          <button disabled={busy} onClick={() => void remove(play)}>削除</button></div>
      </li>)}</ul> : <p className={styles.muted}>まだ記録がありません。</p>}
    </section>
  </section>;
}
