"use client";

import { useState, type FormEvent } from "react";
import { type Account, type Category, type Progress, type ProgressEdit, type Tsum, categories, emptyProgress, applyProgress,
  maxCopies, numberLabel, searchKey, skillAt, skillLabel, skillOptions } from "@/lib/tsum-collection/model";
import { secureUrl } from "@/lib/tsum-collection/catalog";
import styles from "./collection.module.css";

const states = {
  all: "すべての状態", max: "スキルMAX", notMax: "未スキルマ", unowned: "未所持",
  unentered: "未入力", growing: "育成中", favorite: "お気に入り", recent: "最近追加",
} as const;
const orders = {
  newest: "登場日が新しい順", oldest: "登場日が古い順", collection: "索引掲載順", name: "名前順",
  remaining: "残り体数が少ない順", most: "残り体数が多い順", high: "スキルが高い順", low: "スキルが低い順",
} as const;
type Filters = { q: string; category: "all" | Category; state: keyof typeof states; sort: keyof typeof orders; page: number };
const PAGE_SIZE = 36;

function included(tsum: Tsum, progress: Progress, state: Filters["state"]) {
  const copies = progress.copies;
  const max = maxCopies(tsum.steps);
  if (state === "favorite") return progress.favorite;
  if (state === "recent") return !!tsum.created_at && Date.now() - Date.parse(tsum.created_at) <= 30 * 86400000;
  if (state === "unentered") return copies === null;
  if (state === "unowned") return copies === 0;
  if (state === "notMax") return copies !== null && (max === null || copies < max);
  if (state === "max") return copies !== null && copies === max;
  if (state === "growing") return copies !== null && copies > 0 && copies !== max;
  return true;
}

function sortable(tsum: Tsum, progress: Progress, sort: Filters["sort"]) {
  if (sort === "remaining" || sort === "most") {
    const max = maxCopies(tsum.steps);
    return max === null || progress.copies === null ? null : max - progress.copies;
  }
  if (sort === "high" || sort === "low") {
    if (progress.copies === null) return null;
    const state = skillAt(tsum, progress.copies);
    const stepsBefore = tsum.steps?.slice(0, state.level - 1).reduce((sum, current) => sum + current, 1) ?? 1;
    const next = tsum.steps?.[state.level - 1] ?? 1;
    return state.level ? state.level + (progress.copies - stepsBefore) / next : 0;
  }
  if (sort === "collection") return tsum.collection_order;
  if (sort === "newest" || sort === "oldest") return tsum.release_date ? Date.parse(tsum.release_date) : null;
  return null;
}

function ImageTile({ tsum }: { tsum: Tsum }) {
  const [failed, setFailed] = useState("");
  const url = tsum.image_url;
  return <div className={styles.tile} aria-hidden="true">
    {url && tsum.image_license && url !== failed && secureUrl(url)
      ? // eslint-disable-next-line @next/next/no-img-element
      <img src={url} alt="" width="44" height="44" loading="lazy" referrerPolicy="no-referrer" onError={() => setFailed(url)} />
      : <span>{Array.from(tsum.name)[0]}</span>}
  </div>;
}

function SkillControls({ tsum, progress, onChange }: { tsum: Tsum; progress: Progress; onChange: (change: ProgressEdit) => void }) {
  const [level, setLevel] = useState(Math.max(1, skillAt(tsum, progress.copies).level));
  const options = skillOptions(tsum, level);
  const goalOptions = (tsum.steps ?? []).flatMap((_, i) => skillOptions(tsum, i + 1).slice(0, 1))
    .concat(skillOptions(tsum, (tsum.steps?.length ?? 0) + 1));
  function submitProgress(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const value = new FormData(event.currentTarget).get("copies");
    if (value !== null) onChange({ type: "set", copies: Number(value) });
  }
  function submitGoal(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const value = new FormData(event.currentTarget);
    onChange({ type: "goal", favorite: value.has("favorite"), target: value.get("target") ? Number(value.get("target")) : null,
      tickets: Number(value.get("tickets")) });
  }
  return <div className={styles.detailGrid}>
    <form onSubmit={submitProgress} className={styles.form}>
      <strong>SL・進捗から入力</strong>
      <div className={styles.actions}>
        <label>スキルレベル<select value={level} onChange={e => setLevel(Number(e.target.value))}>
          {Array.from({ length: (tsum.steps?.length ?? 0) + 1 }, (_, i) => <option key={i} value={i + 1}>SL{i + 1}</option>)}
        </select></label>
        <label>進捗<select key={level} name="copies" defaultValue={options.some(option => option.copies === progress.copies) ? progress.copies ?? undefined : undefined}>
          {options.filter(option => option.percent !== null || option.max).map(option => <option key={option.copies} value={option.copies}>
            {option.max ? "MAX" : `${option.percent}%`} ({option.copies} 体)
          </option>)}
        </select></label>
        <button>反映</button>
      </div>
      {tsum.display_rule === null && tsum.steps?.length ? <p className={styles.muted}>ゲーム内の％表示を確認できた段階のみ選べます。</p> : null}
      <div className={styles.actions}>
        <button type="button" onClick={() => onChange({ type: "set", copies: 0 })}>未所持にする</button>
        <button type="button" onClick={() => onChange({ type: "set", copies: null })}>未入力に戻す</button>
      </div>
    </form>
    <form onSubmit={submitGoal} className={styles.form}>
      <strong>育成目標</strong>
      <div className={styles.actions}>
        <label className={styles.check}><input name="favorite" type="checkbox" defaultChecked={progress.favorite} />お気に入り</label>
        <label>目標SL<select name="target" defaultValue={progress.target ?? ""}>
          <option value="">設定なし</option>
          {goalOptions.map(option => <option value={option.copies} key={option.copies}>{skillLabel(tsum, option.copies)}</option>)}
        </select></label>
        <label>使用予定チケット<input name="tickets" type="number" min="0" max="1000000" defaultValue={progress.tickets} required /></label>
        <button>目標を保存</button>
      </div>
      <div className={styles.actions}><a href={tsum.source_url} target="_blank" rel="noreferrer">マスタ出典 ↗</a>
        {tsum.image_license && <span className={styles.muted}>画像利用条件 · {tsum.image_license}</span>}
      </div>
    </form>
  </div>;
}

export function TsumList({ rows, account, userId, onChange, undo, undoLabel, affected }: {
  rows: Tsum[]; account: Account; userId: string; onChange: (tsum: Tsum, change: ProgressEdit, hidden?: boolean) => void;
  undo: () => void; undoLabel: string; affected: string;
}) {
  const storage = `tsum-collection:filters:${userId}`;
  const [filters, setFilters] = useState<Filters>(() => {
    const defaults: Filters = { q: "", category: "all", state: "all", sort: "newest", page: 1 };
    try {
      const saved = JSON.parse(localStorage.getItem(storage) || "{}");
      return { ...defaults, ...saved };
    } catch { return defaults; }
  });
  const [detail, setDetail] = useState<string | null>(null);
  function filter(patch: Partial<Filters>) {
    const next = { ...filters, page: 1, ...patch };
    setFilters(next);
    try { localStorage.setItem(storage, JSON.stringify(next)); } catch { /* filtering still works */ }
  }
  const q = searchKey(filters.q);
  const results = rows.filter(tsum =>
    (filters.category === "all" || tsum.category === filters.category) &&
    included(tsum, account.progress[tsum.id] ?? emptyProgress, filters.state) &&
    (!q || [tsum.name, ...tsum.aliases].some(name => searchKey(name).includes(q))));
  const direction = ["newest", "most", "high"].includes(filters.sort) ? -1 : 1;
  results.sort((a, b) => {
    const pa = sortable(a, account.progress[a.id] ?? emptyProgress, filters.sort);
    const pb = sortable(b, account.progress[b.id] ?? emptyProgress, filters.sort);
    if (pa !== pb) {
      if (pa === null) return 1;
      if (pb === null) return -1;
      return (pa - pb) * direction;
    }
    return a.name.localeCompare(b.name, "ja");
  });
  const pages = Math.max(1, Math.ceil(results.length / PAGE_SIZE));
  const page = Math.min(pages, Math.max(1, filters.page));
  const entered = rows.reduce((count, tsum) => count + (account.progress[tsum.id]?.copies != null ? 1 : 0), 0);
  const visible = results.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE);
  function edit(tsum: Tsum, progress: Progress, change: ProgressEdit) {
    const next = applyProgress(tsum, progress, change);
    onChange(tsum, change, !included(tsum, next, filters.state));
  }
  return <section className={styles.stack}>
    <div className={styles.sectionHead}>
      <div><h1>ツム一覧</h1><p className={styles.muted}>入力済み {numberLabel(entered)} / {numberLabel(rows.length)} 種</p></div>
      <button aria-pressed={filters.state === "unentered"} onClick={() => filter({ state: filters.state === "unentered" ? "all" : "unentered" })}>未入力を表示</button>
    </div>
    <div className={styles.panel}>
      <div className={styles.filters}>
        <label className={styles.search}>ツム名・別名<input type="search" value={filters.q} onChange={e => filter({ q: e.target.value })} placeholder="ツム名で検索" /></label>
        <label>状態<select value={filters.state} onChange={e => filter({ state: e.target.value as Filters["state"] })}>
          {Object.entries(states).map(([id, label]) => <option key={id} value={id}>{label}</option>)}
        </select></label>
        <label>並び順<select value={filters.sort} onChange={e => filter({ sort: e.target.value as Filters["sort"] })}>
          {Object.entries(orders).map(([id, label]) => <option key={id} value={id}>{label}</option>)}
        </select></label>
      </div>
      <div className={styles.chips} aria-label="分類">
        {Object.entries({ all: "すべて", ...categories }).map(([id, label]) => <button key={id} aria-pressed={id === filters.category}
          onClick={() => filter({ category: id as Filters["category"] })}>{label}</button>)}
      </div>
    </div>
    {(undoLabel || affected) && <div className={styles.notice}><span role="status">{affected || `${undoLabel}を更新しました。`}</span>
      {undoLabel && <button onClick={undo}>直前の操作を取り消す</button>}
    </div>}
    <div className={styles.list} aria-label="検索結果">
      <div className={styles.listHead} aria-hidden="true"><span>ツム・分類</span><span>スキル</span><span>換算体数</span><span>残り体数</span><span>育成操作</span></div>
      {visible.length === 0 && <p className={styles.empty}>{rows.length ? "条件に一致するツムがありません。" : "出典付きのマスタを取り込むと、ここで育成状況を入力できます。"}</p>}
      {visible.map(tsum => {
        const progress = account.progress[tsum.id] ?? emptyProgress;
        const max = maxCopies(tsum.steps);
        const copies = progress.copies;
        const remaining = copies === null || max === null ? null : max - copies;
        const label = skillLabel(tsum, copies);
        return <div key={tsum.id} className={styles.listItem}>
          <div className={styles.row}>
            <div className={styles.identity}><ImageTile tsum={tsum} /><div>
              <strong>{tsum.name}</strong>
              <div className={styles.rowMeta}><span data-kind={tsum.category} className={styles.category}>{categories[tsum.category]}</span>
                {progress.favorite && <span aria-label="お気に入り">★</span>}
              </div>
            </div></div>
            <span className={copies !== null && copies === max ? styles.max : styles.skill}>{label}</span>
            <span className={styles.count}>{numberLabel(copies)} / {numberLabel(max)} <small>体</small></span>
            <span className={styles.left}><small>残り </small>{numberLabel(remaining)} <small>体</small></span>
            <div className={styles.rowActions}>
              <button type="button" aria-label={`${tsum.name}を1体減らす`} disabled={copies === 0} onClick={() => edit(tsum, progress, { type: "delta", amount: -1 })}>−</button>
              <button type="button" className={styles.primary} aria-label={`${tsum.name}を1体増やす`} disabled={copies === (max ?? 1)}
                onClick={() => edit(tsum, progress, { type: "delta", amount: 1 })}>＋</button>
              <button type="button" aria-label={`${tsum.name}をスキルMAXにする`} disabled={max === null || copies === max}
                onClick={() => edit(tsum, progress, { type: "max" })}>MAX</button>
              <button type="button" className={styles.details} aria-label={`${tsum.name}の詳細`} aria-expanded={detail === tsum.id}
                onClick={() => setDetail(detail === tsum.id ? null : tsum.id)}>詳細</button>
            </div>
          </div>
          {detail === tsum.id && <SkillControls tsum={tsum} progress={progress} onChange={change => edit(tsum, progress, change)} />}
        </div>;
      })}
    </div>
    <div className={styles.pagination}>
      <button disabled={page <= 1} onClick={() => filter({ page: page - 1 })}>前へ</button>
      <span aria-live="polite">{numberLabel(results.length)} 種 ／ {page} / {pages} ページ</span>
      <button disabled={page >= pages} onClick={() => filter({ page: page + 1 })}>次へ</button>
    </div>
  </section>;
}
