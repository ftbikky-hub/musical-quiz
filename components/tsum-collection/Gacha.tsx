"use client";

import { useMemo, useState, type FormEvent } from "react";
import { type Account, type Plan, type Tsum, acceptsSkillTickets, boxes, daysUntil, maxCopies, numberLabel } from "@/lib/tsum-collection/model";
import { skillLabel } from "@/lib/tsum-collection/model";
import { evaluate, simulateExclusions } from "@/lib/tsum-collection/gacha";
import { secureUrl } from "@/lib/tsum-collection/catalog";
import { type Save } from "./Dashboard";
import { TsumPicker } from "./TsumPicker";
import styles from "./collection.module.css";

const defaults: Omit<Plan, "id"> = {
  name: "", kind: "select", currency: "coins", price: 30000, begins: "", ends: "", confirmed: false, source: "",
  target: "", goal: 1, tickets: 0, budget: 0, excludes_max: true, model: "equal", members: [],
};

function Results({ plan, account, catalog }: { plan: Plan; account: Account; catalog: Map<string, Tsum> }) {
  const [simulation, setSimulation] = useState("");
  const without = evaluate(plan, account, catalog, 0);
  const withTickets = evaluate(plan, account, catalog, plan.tickets);
  const unit = plan.currency === "coins" ? "コイン" : "メダル";
  if (!without || !withTickets) return <p className={styles.notice}>目標ツムの育成状況と確認済みの育成必要数がそろうと試算できます。</p>;
  const percent = (value: number | null) => value === null ? "—" : `${new Intl.NumberFormat("ja-JP", { maximumFractionDigits: 5 }).format(value * 100)}%`;
  const pretty = (value: number | null, unit = "") => value === null ? "—" : `${numberLabel(Math.round(value * 100) / 100)} ${unit}`;
  const balance = account.wallet[plan.currency];
  const short = balance === null ? null : Math.max(0, plan.budget - balance);
  const days = plan.ends ? daysUntil(plan.ends) : 0;
  return <div className={styles.stack}>
    <p className={styles.muted}>{withTickets.finite ? "有限在庫からの均等抽選（超幾何分布）。ミッション報酬は在庫に含めません。" :
      plan.model === "equal" ? "各ツムを均等と仮定した固定ラインナップの推定です。抽選中の対象除外は反映しません。" :
      "入力した提供割合を対象内で正規化した固定ラインナップの試算です。抽選中の対象除外は反映しません。"}
      {withTickets.unknown && " 進捗・育成数が未入力のツムは排出対象に含めています。"}
      {plan.model === "weighted" && withTickets.chance === null && " 対象ツムすべてに提供割合を入力してください。"}
    </p>
    <p>{plan.members.length} 種を登録 ／ 抽選対象 {withTickets.entries} 種（MAX除外 {withTickets.excluded} 種） ／ 予算で {numberLabel(withTickets.draws)} 回</p>
    <div className={styles.twoCols}>
      {[["チケットなし", without], [`チケット ${withTickets.used} 枚使用`, withTickets]].map(([label, result]) => {
        const v = result as typeof withTickets;
        return <div className={styles.result} key={String(label)}><h3>{String(label)}</h3>
          <dl className={styles.metrics}>
            <div><dt>ガチャ必要数</dt><dd>{numberLabel(v.needed)} 体</dd></div>
            <div><dt>予算内の達成確率</dt><dd>{percent(v.chance)}</dd></div>
            <div><dt>期待入手数</dt><dd>{pretty(v.expected, "体")}</dd></div>
            <div><dt>平均必要額</dt><dd>{pretty(v.average, unit)}</dd></div>
            {[50, 80, 90].map((threshold, i) => <div key={threshold}><dt>{threshold}%達成の予算</dt><dd>{pretty(v.budgets[i], unit)}</dd></div>)}
          </dl>
        </div>;
      })}
    </div>
    {!withTickets.finite && plan.excludes_max && <div className={styles.actions}>
      <button type="button" onClick={() => {
        const result = simulateExclusions(plan, account, catalog);
        setSimulation(result ? `達成 ${result.successes} / ${numberLabel(result.trials)} 回（${percent(result.successes / result.trials)}）` :
          "全対象の育成状況・必要数・提供割合を確認するか、試算の予算を減らしてください。");
      }}>抽選途中のMAX除外も試算</button>
      <span role="status">{simulation}</span>
    </div>}
    {short !== null && <p className={styles.muted}>予算まで残り {numberLabel(short)} {unit}
      {days > 0 && ` ／ 終了まで ${days} 日（1日あたり ${numberLabel(Math.ceil(short / days))} ${unit}）`}</p>}
  </div>;
}

export function Gacha({ account, rows, catalog, save, busy }: {
  account: Account; rows: Tsum[]; catalog: Map<string, Tsum>; save: Save; busy: boolean;
}) {
  const [plan, setPlan] = useState<Plan>({ ...defaults, id: "" });
  const [member, setMember] = useState("");
  const [message, setMessage] = useState("");
  const tsum = catalog.get(plan.target);
  const canUseTickets = acceptsSkillTickets(tsum);
  const cap = maxCopies(tsum?.steps ?? null);
  const current = tsum ? account.progress[tsum.id]?.copies ?? null : null;
  const candidates = useMemo(() => rows.filter(row => !plan.members.some(m => m.id === row.id)), [rows, plan.members]);
  const patch = (value: Partial<Plan>) => setPlan(previous => ({ ...previous, ...value }));
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setMessage("");
    const value = { ...plan, id: plan.id || crypto.randomUUID() };
    if (value.source && !secureUrl(value.source)) { setMessage("出典はHTTPSのURLを指定してください。"); return; }
    if (value.confirmed && (!value.source || !value.members.length)) { setMessage("確定した開催には出典とラインナップを入力してください。"); return; }
    try {
      await save({ kind: "plan", id: crypto.randomUUID(), value, revision: account.revision });
      setPlan(value);
      setMessage("計画を保存しました。");
    } catch (error) { setMessage(error instanceof Error ? error.message : "保存できませんでした。"); }
  }
  async function erase() {
    if (!plan.id || !window.confirm(`「${plan.name}」を削除しますか？`)) return;
    try {
      await save({ kind: "delete_plan", id: crypto.randomUUID(), item: plan.id, revision: account.revision });
      setPlan({ ...defaults, id: "" }); setMessage("計画を削除しました。");
    } catch (error) { setMessage(error instanceof Error ? error.message : "削除できませんでした。"); }
  }
  function pickKind(kind: Plan["kind"]) {
    const currency = kind === "plus" ? "medals" : "coins";
    patch({ kind, currency, excludes_max: !["pickup","happiness","other"].includes(kind),
      price: kind === "premium" ? account.wallet.premium_price : kind === "select" || kind === "pickup" ? 30000 : 1 });
  }
  return <section className={styles.stack}>
    <div className={styles.sectionHead}><h1>ガチャ計画</h1>
      <button onClick={() => { setPlan({ ...defaults, id: "" }); setMessage(""); }}>新しい計画</button></div>
    {account.plans.length > 0 && <section className={styles.panel}>
      <label>保存済みの計画<select value={plan.id} onChange={event => {
        setPlan(account.plans.find(item => item.id === event.target.value) ?? { ...defaults, id: "" }); setMember(""); setMessage("");
      }}><option value="">新しい計画</option>
        {account.plans.map(item => <option key={item.id} value={item.id}>{item.confirmed ? "" : "仮 · "}{item.name}</option>)}
      </select></label>
    </section>}
    <form className={styles.panel} onSubmit={submit}>
      <h2>開催情報・目標</h2>
      <div className={styles.formGrid}>
        <label>開催名<input value={plan.name} onChange={e => patch({ name: e.target.value })} maxLength={120} required /></label>
        <label>BOXの種類<select value={plan.kind} onChange={e => pickKind(e.target.value as Plan["kind"])}>
          {Object.entries(boxes).map(([key, label]) => <option value={key} key={key}>{label}</option>)}
        </select></label>
        <label>開始（日本時間）<input type="datetime-local" value={plan.begins} onChange={e => patch({ begins: e.target.value })} /></label>
        <label>終了（日本時間）<input type="datetime-local" min={plan.begins || undefined} value={plan.ends} onChange={e => patch({ ends: e.target.value })} /></label>
        <label>1回の価格<input type="number" min="1" max="1000000" value={plan.price || ""} onChange={e => patch({ price: Number(e.target.value) })} required /></label>
        <label>通貨<select disabled={plan.kind !== "other"} value={plan.currency} onChange={e => patch({ currency: e.target.value as Plan["currency"] })}>
          <option value="coins">コイン</option><option value="medals">メダル</option>
        </select></label>
        <label>開催状況<select value={plan.confirmed ? "confirmed" : "draft"} onChange={e => patch({ confirmed: e.target.value === "confirmed" })}>
          <option value="draft">仮計画</option><option value="confirmed">公表済み</option>
        </select></label>
        <label>出典URL<input type="url" required={plan.confirmed} value={plan.source} onChange={e => patch({ source: e.target.value })} /></label>
      </div>
      <div className={styles.formGrid}>
        <TsumPicker rows={rows} label="目標ツム" value={plan.target} onChange={target => {
          const max = maxCopies(catalog.get(target)?.steps ?? null);
          patch({ target, goal: max ?? 1 });
        }} required />
        <label>目標の累計育成体数<input type="number" min="1" max={cap ?? 1} value={plan.goal || ""}
          onChange={e => patch({ goal: Number(e.target.value) })} required />
          {tsum && <small>{skillLabel(tsum, current)} → {plan.goal > 0 ? skillLabel(tsum, plan.goal) : "—"}</small>}
        </label>
        <label>ガチャ予算<input type="number" min="0" max="1000000000000" value={plan.budget}
          onChange={e => patch({ budget: Number(e.target.value) })} required /></label>
        {canUseTickets ?
          <label>使用予定チケット（保有 {account.wallet.tickets} 枚）<input type="number" min="0" max={account.wallet.tickets}
            value={plan.tickets} onChange={e => patch({ tickets: Number(e.target.value) })} required /></label> :
          <p className={styles.muted}>目標ツムはスキルチケット使用不可です。</p>}
      </div>
      <h3>ラインナップ</h3>
      <div className={styles.actions}>
        <TsumPicker rows={candidates} label="追加するツム" value={member} onChange={setMember} />
        <button type="button" disabled={!member || plan.members.length >= 200} onClick={() => {
          patch({ members: [...plan.members, { id: member, stock: 1, weight: null }] }); setMember("");
        }}>追加</button>
      </div>
      {plan.kind !== "pickup" && <div className={styles.actions}>
        <label>確率モデル<select value={plan.model} onChange={e => patch({ model: e.target.value as Plan["model"] })}>
          <option value="equal">均等と仮定</option><option value="weighted">提供割合を入力</option>
        </select></label>
        <label className={styles.check}><input type="checkbox" checked={plan.excludes_max}
          onChange={e => patch({ excludes_max: e.target.checked })} />スキルMAXのツムを除外</label>
      </div>}
      <ul className={styles.goalList}>{plan.members.map((item, i) => {
        function update(value: Partial<Plan["members"][number]>) {
          patch({ members: plan.members.map((entry, index) => index === i ? { ...entry, ...value } : entry) });
        }
        const name = catalog.get(item.id)?.name ?? item.id;
        return <li key={item.id}><strong>{name}</strong>
          {plan.kind === "pickup" && <label>在庫数<input aria-label={`${name}の在庫数`} type="number" min="1" max="99"
            value={item.stock || ""} onChange={e => update({ stock: Number(e.target.value) })} required /></label>}
          {plan.kind !== "pickup" && plan.model === "weighted" && <label>提供割合（%）<input aria-label={`${name}の提供割合`} type="number"
            min="0" max="100" step="any" value={item.weight ?? ""} onChange={e => update({ weight: e.target.value === "" ? null : Number(e.target.value) })} /></label>}
          <button type="button" aria-label={`${name}をラインナップから削除`} onClick={() => patch({ members: plan.members.filter(m => m.id !== item.id) })}>外す</button>
        </li>;
      })}</ul>
      <div className={styles.actions}><button className={styles.primary} disabled={busy || !rows.length}>計画を保存</button>
        {plan.id && <button type="button" onClick={() => void erase()} disabled={busy}>計画を削除</button>}
        <span role="status">{message}</span>
      </div>
    </form>
    <section className={styles.panel}><h2>ガチャの試算</h2><Results key={JSON.stringify(plan) + account.revision} plan={plan} account={account} catalog={catalog} /></section>
  </section>;
}
