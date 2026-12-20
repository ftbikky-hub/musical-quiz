"use client";
import Link from "next/link";
import {useState} from "react";
import {summarize,seatLabel,categories} from "@/lib/theater-resume/model";
import type {ResumeRow} from "@/lib/theater-resume/store";
import type {migrationCandidates} from "@/lib/theater-resume/model";
import {importResume,confirmResume} from "@/app/theater-log/resume-actions";
import {OfficialSeatMap} from "./OfficialSeatMap";
import {seatLayouts} from "@/lib/theater-seats/layouts";
import s from "./resume.module.css";
type Candidate=ReturnType<typeof migrationCandidates>[number];
const moneyLabels:Record<string,string>={year:"年別",month:"月別",work:"作品別",category:"カテゴリー別"};
const statusLabels:Record<string,string>={planned:"予定",attended:"観劇済み",resale:"リセール",cancelled:"キャンセル",lost:"落選",deadline:"申込締切"};
export function ResumeDashboard({rows,candidates,today,name,warning,initialTab}:{rows:ResumeRow[];candidates:Candidate[];today:string;name:string;warning?:string;initialTab?:string}){
 const [tab,setTab]=useState(initialTab==="stats"?"stats":"history"),[find,setFind]=useState(""),[category,setCategory]=useState(""),[state,setState]=useState(""),[from,setFrom]=useState(""),[to,setTo]=useState(""),[month,setMonth]=useState(""),[year,setYear]=useState(""),[actor,setActor]=useState(""),[workFilter,setWorkFilter]=useState(""),[venueFilter,setVenueFilter]=useState(""),[roleFilter,setRoleFilter]=useState("");
 const stats=summarize(rows,today),query=find.normalize("NFKC").toLowerCase();
 const contains=(a:string|null|undefined,b:string)=>!b||!!a?.normalize("NFKC").toLocaleLowerCase().includes(b.normalize("NFKC").toLocaleLowerCase());
 const filtered=rows.filter(r=>contains(r.work_title,workFilter)&&contains(r.theater,venueFilter)&&(!roleFilter||r.casts.some(c=>contains(c.role_name,roleFilter)))&&(!from||r.watched_on>=from)&&(!to||r.watched_on<=to)&&(!month||r.watched_on.startsWith(month))&&(!year||r.watched_on.startsWith(year))&&(!category||r.category===category)&&(!state||r.attendance_status===state)&&(!actor||r.casts.some(c=>c.confirmation==="confirmed"&&c.actor_name.replace(/\s/gu,"").includes(actor.replace(/\s/gu,""))))&&(!query||[r.work_title,r.theater,...r.casts.flatMap(c=>[c.actor_name,c.role_name])].some(v=>v?.normalize("NFKC").toLowerCase().includes(query))));
 const future=filtered.filter(r=>r.attendance_status==="planned"&&r.watched_on>=today).sort((a,b)=>(a.watched_on+(a.start_time||"")).localeCompare(b.watched_on+(b.start_time||"")));
 const past=filtered.filter(r=>r.watched_on<=today).sort((a,b)=>(b.watched_on+(b.start_time||"")).localeCompare(a.watched_on+(a.start_time||"")));
 const futureAll=filtered.filter(r=>r.watched_on>today||(r.watched_on===today&&r.attendance_status==="planned")).sort((a,b)=>(a.watched_on+(a.start_time||"")).localeCompare(b.watched_on+(b.start_time||"")));
 const pendingPlans=candidates.filter(c=>c.suggestedStatus==="planned"&&c.date>=today).sort((a,b)=>(a.date+(a.time||"")).localeCompare(b.date+(b.time||"")));
 const nextFromPlan=pendingPlans[0]&&(!future[0]||(pendingPlans[0].date+(pendingPlans[0].time||""))<(future[0].watched_on+(future[0].start_time||"")));
 function planCard(c:Candidate){return <article key={c.source+":"+c.sourceId} className={s.record}><div className={s.date}><strong>{c.date.slice(5).replace("-","/")}</strong><small>{c.time||"時刻未登録"}</small></div><div className={s.recordBody}><span className={s.badge}>予定から表示</span><h3>{c.title}</h3><p>{c.venue}</p><form action={importResume}><input type="hidden" name="source" value={c.source+":"+c.sourceId}/><button>予定から記録を作成</button></form></div></article>}
 const recent=past.find(r=>r.attendance_status==="attended");
 const groups=new Map<string,ResumeRow[]>();past.forEach(r=>{const k=r.watched_on.slice(0,7);groups.set(k,[...(groups.get(k)||[]),r])});
 function card(r:ResumeRow,compact=false){return <article key={r.id} className={s.record}><div className={s.date}><strong>{r.watched_on.slice(5).replace("-","/")}</strong><small>{r.start_time?.slice(0,5)||"時刻未登録"}</small></div><div className={s.recordBody}><span className={s.badge}>{statusLabels[r.attendance_status||""]||"未設定"}</span><h3><Link href={"/theater-log/"+r.id}>{r.work_title}</Link></h3><p>{r.theater||"劇場未登録"} ／ {r.category}</p>{!compact&&<><p>{seatLabel(r)||r.seat||"座席未登録"} {r.paid_amount!=null&&" ／ "+r.paid_amount.toLocaleString("ja-JP")+"円"}</p>{r.casts.length>0&&<p>{r.casts.slice(0,3).map(c=>c.actor_name+(c.confirmation==="confirmed"?"":"（予定・候補）")).join("、")}</p>}</>}{r.attendance_status==="planned"&&r.watched_on<=today&&<form action={confirmResume}><input type="hidden" name="id" value={r.id}/><button>観劇済みを確認</button></form>}</div></article>}
 return <main className={s.main}>
  <header className={s.hero}><p className={s.eyebrow}>MY THEATRE RESUME</p><h1>私の観劇履歴書</h1><p>{name}さんと舞台が出会った、ひとつひとつの記録。</p><div className={s.actions}><Link href="/theater-log/new" aria-label="＋ 手動で記録する">＋ 手動登録</Link><button disabled title="画像読み取りは第3段階で追加">画像読取（準備中）</button><Link href="/plans">私の予定</Link></div></header>
  <section className={s.metrics} aria-label="観劇の集計">{[["通算観劇",stats.theatre+"回"],["今年の観劇",stats.annual+"回"],["コンサート",stats.concerts+"回"],["実支払額",stats.paidTotal.toLocaleString("ja-JP")+"円"]].map(([label,value])=><div key={label}><small>{label}</small><strong>{value}</strong></div>)}</section>
  <p className={s.note}>回数・金額は観劇済みを確認した公演だけを集計。金額未登録 {stats.unknownAmounts}件。</p>{warning&&<p role="status">{warning}</p>}
  <nav className={s.tabs} aria-label="履歴書の表示">{[["history","観劇履歴"],["seats","座席マップ"],["stats","集計・ランキング"]].map(([key,label])=><button key={key} aria-pressed={tab===key} onClick={()=>setTab(key)}>{label}</button>)}</nav>
  {tab==="history"&&<>
   <section className={s.spotlights}><div><h2>次の舞台</h2>{nextFromPlan?planCard(pendingPlans[0]):future[0]?card(future[0],true):<p>登録済みの次回予定はありません。</p>}</div><div><h2>最近の観劇</h2>{recent?card(recent,true):<p>観劇済みの記録はまだありません。</p>}</div></section>
   <details className={s.panel}><summary>検索・絞り込み</summary><div className={s.filters}>
    <label>作品・劇場・俳優・役名<input type="search" value={find} onChange={e=>setFind(e.target.value)}/></label>
    <label>作品名<input value={workFilter} onChange={e=>setWorkFilter(e.target.value)}/></label>
    <label>劇場名<input value={venueFilter} onChange={e=>setVenueFilter(e.target.value)}/></label>
    <label>俳優名（確認済み）<input value={actor} onChange={e=>setActor(e.target.value)}/></label>
    <label>役名<input value={roleFilter} onChange={e=>setRoleFilter(e.target.value)}/></label>
    <label>年<input type="number" min="1900" max="2199" placeholder="2026" value={year} onChange={e=>setYear(e.target.value)}/></label>
    <label>月<input type="month" value={month} onChange={e=>setMonth(e.target.value)}/></label>
    <label>開始日<input type="date" value={from} onChange={e=>setFrom(e.target.value)}/></label><label>終了日<input type="date" value={to} onChange={e=>setTo(e.target.value)}/></label>
    <label>カテゴリー<select value={category} onChange={e=>setCategory(e.target.value)}><option value="">すべて</option>{categories.map(c=><option key={c}>{c}</option>)}</select></label>
    <label>状態<select value={state} onChange={e=>setState(e.target.value)}><option value="">すべて</option>{Object.entries(statusLabels).map(([v,label])=><option key={v} value={v}>{label}</option>)}</select></label>
    {actor&&<button onClick={()=>setActor("")}>俳優条件を解除：{actor}</button>}
   </div></details>
   <details className={s.panel}><summary>将来予定の全件一覧（{futureAll.length+pendingPlans.length}件）</summary>{futureAll.map(r=>card(r))}{pendingPlans.map(planCard)}{!futureAll.length&&!pendingPlans.length&&<p>該当する予定はありません。</p>}</details>
   {[...groups].map(([key,records])=><section key={key}><h2 className={s.month}>{key.replace("-","年")}月 <small>{records.length}件</small></h2><div className={s.list}>{records.map(r=>card(r))}</div></section>)}
   {!past.length&&<p className={s.panel}>履歴がまだありません。行動記録や予定からの候補を確認して取り込めます。</p>}
   <details className={s.panel} open={rows.length===0}><summary>行動記録・予定から取り込む（{candidates.length}候補）</summary><p className={s.note}>元データを残し、関連IDで再登録を防ぎます。行動記録の過去分は観劇済みとして、カレンダー予定は過去日でも予定として登録します。</p>
    <form action={importResume}><label><input type="checkbox" onChange={e=>{const checked=e.target.checked;e.currentTarget.form?.querySelectorAll<HTMLInputElement>('input[name="source"]').forEach(input=>{input.checked=checked})}}/> すべて選択</label><div className={s.candidates}>{candidates.map(c=><label key={c.source+":"+c.sourceId}><input type="checkbox" name="source" value={c.source+":"+c.sourceId}/><span><strong>{c.date} {c.time}　{c.title}</strong><small>{c.venue} ／ {c.source==="activity"?"行動記録":"予定"} ／ {statusLabels[c.suggestedStatus]}</small></span></label>)}</div><button disabled={!candidates.length}>選択した候補を一括登録</button></form>
   </details>
  </>}
  {tab==="stats"&&<div className={s.rankings}>{[["年別",stats.years],["月別",stats.months],["作品別",stats.works],["劇場別",stats.theaters],["カテゴリー別",stats.categories]].map(([title,list])=><section className={s.panel} key={String(title)}><h2>{String(title)}</h2><ol>{(list as {label:string;count:number}[]).map(r=><li key={r.label}>{r.label}<strong>{r.count}回</strong></li>)}</ol></section>)}{stats.moneyGroups.map(g=><section key={g.group} className={s.panel}><h2>{moneyLabels[g.group]}の実支払額</h2><ol>{g.rows.map(r=><li key={r.label}>{r.label}<strong>{r.amount.toLocaleString("ja-JP")}円</strong><small>　未登録 {r.missing}件</small></li>)}</ol></section>)}<section className={s.panel}><h2>実際に観た俳優</h2><p className={s.note}>確認済みキャストのみ。名前の空白を統一し、公演ごとに1回だけ集計します。</p><ol>{stats.actors.map(a=><li key={a.name}><button onClick={()=>{setActor(a.name);setTab("history")}}>{a.name}</button><strong>{a.count}回</strong><details><summary>作品・役名別</summary>{a.roles.map(r=><p key={r.label}>{r.label}　{r.count}回</p>)}</details></li>)}</ol></section></div>}
  {tab==="seats"&&<><OfficialSeatMap rows={rows} today={today} layouts={seatLayouts}/><p className={s.note}>照合が完了していない劇場・版は順次追加します。未収載の図を推測で作成していません。</p></>}
 </main>;
}
