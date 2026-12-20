"use client";
import {useMemo,useState,useEffect,useRef} from "react";
import Link from "next/link";
import {seatKey,seatVisits,type SeatLayout} from "@/lib/theater-seats/model";
import type {ResumeRow} from "@/lib/theater-resume/store";
import s from "./seat-map.module.css";
export function OfficialSeatMap({rows,today,layouts}:{rows:ResumeRow[];today:string;layouts:SeatLayout[]}){
 const [layoutId,setLayout]=useState(layouts[0]?.id||""),[floor,setFloor]=useState("1"),[zoom,setZoom]=useState(1),[selected,setSelected]=useState("");
 const viewport=useRef<HTMLDivElement>(null),[mapWidth,setMapWidth]=useState(650);
 useEffect(()=>{const node=viewport.current;if(!node)return;const observer=new ResizeObserver(()=>setMapWidth(node.clientWidth));observer.observe(node);return ()=>observer.disconnect()},[]);
 const layout=layouts.find(l=>l.id===layoutId);
 const result=useMemo(()=>layout?seatVisits(layout,rows,today):null,[layout,rows,today]);
 if(!layout||!result)return <p>公式図との照合済み座席図を準備しています。</p>;
 const floors=[...new Set(layout.seats.map(s=>s.floor))],shown=layout.seats.filter(s=>s.floor===floor);
 const xs=shown.flatMap(s=>s.points.map(p=>p[0])),ys=shown.flatMap(s=>s.points.map(p=>p[1]));
 const minX=Math.min(...xs)-15,minY=Math.min(...ys)-30,width=Math.max(...xs)-minX+15,height=Math.max(...ys)-minY+15;
 const visits=result.visits.get(selected)||[];
 return <section className={s.panel}>
  <h2>公式図に基づく座席マップ</h2>
  <label>劇場・座席図の版<select aria-label="劇場・座席図の版" value={layoutId} onChange={e=>{setLayout(e.target.value);setFloor("1");setSelected("");setZoom(1)}}>{layouts.map(l=><option key={l.id} value={l.id}>{l.theater} ／ {l.label}</option>)}</select></label>
  <div className={s.toolbar}><label>階<select aria-label="座席マップの階" value={floor} onChange={e=>{setFloor(e.target.value);setSelected("")}}>{floors.map(f=><option key={f} value={f}>{f}階</option>)}</select></label><button onClick={()=>setZoom(Math.max(.75,zoom-.25))} aria-label="座席図を縮小">−</button><output>{Math.round(zoom*100)}%</output><button onClick={()=>setZoom(Math.min(4,zoom+.25))} aria-label="座席図を拡大">＋</button><button onClick={()=>setZoom(1)}>リセット</button></div>
  <p className={s.note}>座席図の版を確認した観劇済み記録だけを着色します。色は0回・1回・2回・3回以上。横へスクロールして確認できます。</p>
  <div ref={viewport} className={s.viewport} tabIndex={0} aria-label="拡大・スクロールできる座席図"><svg width={mapWidth*zoom} height={mapWidth*zoom*height/width} viewBox={[minX,minY,width,height].join(" ")} role="group" aria-label={layout.theater+" "+floor+"階"}>
   <text x={minX+width/2} y={minY+12} textAnchor="middle" fontSize="9" fill="#655276">舞台方向</text>
   {layout.rowLabels?.filter(l=>l.floor===floor).map((l,i)=><text key={i} x={l.x} y={l.y} fontSize="7" fill="#685775" pointerEvents="none">{l.row}</text>)}
   {shown.map(seat=>{const key=seatKey(seat.floor,seat.row,seat.number),count=result.visits.get(key)?.length||0;return <g key={key}>
    <polygon points={seat.points.map(p=>p.join(",")).join(" ")} fill={count>=3?"#4c286e":count===2?"#8c59ae":count===1?"#ceb2e6":"#f3eff8"} stroke={selected===key?"#c27714":"#998ba9"} strokeWidth={selected===key?1:.35} role="button" tabIndex={0} aria-label={seat.floor+"階"+seat.row+"列"+seat.number+"番・"+count+"回"} aria-pressed={selected===key} onClick={()=>setSelected(key)} onKeyDown={e=>{if(e.key==="Enter"||e.key===" "){e.preventDefault();setSelected(key)}}}><title>{seat.row}列{seat.number}番・{count}回</title></polygon>
    <text x={seat.points.reduce((n,p)=>n+p[0],0)/4} y={seat.points.reduce((n,p)=>n+p[1],0)/4+1.5} textAnchor="middle" fontSize="4.4" fill={count>=2?"white":"#43374e"} pointerEvents="none">{seat.number}</text>
   </g>})}
  </svg></div>
  {selected&&<div aria-live="polite"><h3>{selected.replaceAll(":","・")} の観劇履歴（{visits.length}回）</h3>{visits.length?<ul>{visits.map(r=><li key={r.id}><Link href={"/theater-log/"+r.id}>{r.watched_on}　{r.work_title}</Link></li>)}</ul>:<p>この座席の確認済み観劇記録はありません。</p>}</div>}
  {(result.unmatched>0||result.unassigned>0)&&<p className={s.note}>図の版が未確認・別の版：{result.unassigned}件 ／ 図に一致しない座席：{result.unmatched}件。該当記録は推測で着色していません。</p>}
  <p className={s.note}>出典：<a href={layout.sourceUrl} target="_blank" rel="noreferrer">劇場公式座席表</a> ／ 照合元取得 {layout.checkedAt.slice(0,10)}。通路・欠番・ブロックは元図の座席座標を保持しています。</p>
 </section>;
}
