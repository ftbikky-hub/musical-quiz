"use client";
import {useMemo,useState,useEffect,useRef} from "react";
import Link from "next/link";
import {seatKey,seatVisits,parseSeatSearch,type SeatLayout,type OfficialSeat} from "@/lib/theater-seats/model";
import type {ResumeRow} from "@/lib/theater-resume/store";
import s from "./seat-map.module.css";
export function OfficialSeatMap({rows,today,layouts,initialLayoutId,publicMode=false,highlighted=[],onSeatSelect,onLayoutChange}:{rows:ResumeRow[];today:string;layouts:SeatLayout[];initialLayoutId?:string;publicMode?:boolean;highlighted?:{kind:string;seat_floor?:string|null;seat_row?:string|null;seat_number?:string|null;seat_layout_id?:string|null}[];onSeatSelect?:(seat:OfficialSeat,layoutId:string)=>void;onLayoutChange?:(id:string)=>void}){
 const [layoutId,setLayout]=useState(initialLayoutId||layouts[0]?.id||""),[floor,setFloor]=useState("1"),[zoom,setZoom]=useState(1),[selected,setSelected]=useState(""),[search,setSearch]=useState(""),[searchMessage,setSearchMessage]=useState("");
 const viewport=useRef<HTMLDivElement>(null),[mapWidth,setMapWidth]=useState(650);
 useEffect(()=>{const node=viewport.current;if(!node)return;const observer=new ResizeObserver(()=>setMapWidth(node.clientWidth));observer.observe(node);return ()=>observer.disconnect()},[]);
 const layout=layouts.find(l=>l.id===layoutId);
 const result=useMemo(()=>layout?seatVisits(layout,rows,today):null,[layout,rows,today]);
 if(!layout||!result)return <p>公式図との照合済み座席図を準備しています。</p>;
 const floors=[...new Set(layout.seats.map(s=>s.floor))],shown=[...layout.seats,...(layout.unavailableSeats||[])].filter(s=>s.floor===floor);
 const xs=shown.flatMap(s=>s.points.map(p=>p[0])),ys=shown.flatMap(s=>s.points.map(p=>p[1]));
 const minX=Math.min(...xs)-15,minY=Math.min(...ys)-30,width=Math.max(...xs)-minX+15,height=Math.max(...ys)-minY+15;
 const visits=result.visits.get(selected)||[];
 const selectedSeat=layout.seats.find(s=>seatKey(s.floor,s.row,s.number)===selected);
 const pick=(seat:OfficialSeat)=>{setSelected(seatKey(seat.floor,seat.row,seat.number));onSeatSelect?.(seat,layout.id)};
 return <section className={s.panel}>
  <h2>公式図に基づく座席マップ</h2>
  <label>劇場・座席図の版<select aria-label="劇場・座席図の版" value={layoutId} onChange={e=>{setLayout(e.target.value);onLayoutChange?.(e.target.value);setSearchMessage("");setFloor("1");setSelected("");setZoom(1)}}>{layouts.map(l=><option key={l.id} value={l.id}>{l.theater} ／ {l.label}</option>)}</select></label>
  <div className={s.toolbar}><label>階<select aria-label="座席マップの階" value={floor} onChange={e=>{setFloor(e.target.value);setSelected("")}}>{floors.map(f=><option key={f} value={f}>{f}階</option>)}</select></label><button onClick={()=>setZoom(Math.max(.75,zoom-.25))} aria-label="座席図を縮小">−</button><output>{Math.round(zoom*100)}%</output><label>倍率<select aria-label="座席図の倍率" value={zoom} onChange={e=>setZoom(Number(e.target.value))}>{[...new Set([.75,1,1.5,2,3,4,6,8,12,zoom])].sort((a,b)=>a-b).map(z=><option key={z} value={z}>{Math.round(z*100)}%</option>)}</select></label><button onClick={()=>setZoom(Math.min(12,zoom+(zoom>=4?1:.25)))} aria-label="座席図を拡大">＋</button><button onClick={()=>setZoom(1)}>リセット</button></div>
  <form onSubmit={e=>{e.preventDefault();const parts=parseSeatSearch(search,floor);if(!parts){setSearchMessage("例：1階3列14番 ／ 2階2G列0番");return}const key=seatKey(parts.floor,parts.row,parts.number);if(!layout.seats.some(s=>seatKey(s.floor,s.row,s.number)===key)){setSearchMessage(layout.unavailableSeats?.some(s=>seatKey(s.floor,s.row,s.number)===key)?"この席は公式図で非販売席です":"この版に一致する座席がありません");return}setFloor(parts.floor);setSelected(key);const found=layout.seats.find(s=>seatKey(s.floor,s.row,s.number)===key);if(found)onSeatSelect?.(found,layout.id);setSearchMessage("")}}><label>座席番号を検索<input aria-label="座席番号を検索" placeholder="1階3列14番" value={search} onChange={e=>setSearch(e.target.value)}/></label><button>座席を検索</button><span role="status">{searchMessage}</span></form>
  <p className={s.note}>{publicMode?"座席をタップ・検索して確認できます。黒い席は公式図の非販売席です。":"座席図の版を確認した観劇済み記録だけを着色します。色は0回・1回・2回・3回以上。黒い席は公式図の非販売席です。"} 横へスクロールして確認できます。</p>
  <div ref={viewport} className={s.viewport} tabIndex={0} aria-label="拡大・スクロールできる座席図"><svg width={mapWidth*zoom} height={mapWidth*zoom*height/width} viewBox={[minX,minY,width,height].join(" ")} role="group" aria-label={layout.theater+" "+floor+"階"}>
   {layout.backgroundUrl&&<image href={layout.backgroundUrl} x={layout.viewBox[0]} y={layout.viewBox[1]} width={layout.viewBox[2]} height={layout.viewBox[3]} aria-hidden="true"/>}
   <text x={minX+width/2} y={minY+12} textAnchor="middle" fontSize="9" fill="#63573e">舞台方向</text>
   {!layout.backgroundUrl&&layout.rowLabels?.filter(l=>l.floor===floor).map((l,i)=><text key={i} x={l.x} y={l.y} fontSize="7" fill="#625b4f" pointerEvents="none">{l.row}</text>)}
   {shown.map(seat=>{const key=seatKey(seat.floor,seat.row,seat.number),count=result.visits.get(key)?.length||0,unavailable=!!layout.unavailableSeats?.some(s=>seatKey(s.floor,s.row,s.number)===key);const person=highlighted.find(p=>(!p.seat_layout_id||p.seat_layout_id===layout.id)&&seatKey(p.seat_floor||"",p.seat_row||"",p.seat_number||"")===key),verified=person?.seat_layout_id===layout.id;return <g key={key}>
    <path d={seat.path||"M"+seat.points.map(p=>p.join(",")).join(" L")+" Z"} fill={unavailable?"#282828":person&&verified?(person.kind==="partner"?"#9584c1":"#d4a740"):count>=3?"#172e43":count===2?"#6c7f8e":count===1?"#d4bd88":layout.backgroundUrl?"transparent":"#f8f3e7"} stroke={selected===key||person?"#c27714":layout.backgroundUrl?"transparent":"#998ba9"} strokeWidth={selected===key||person?1:.35} strokeDasharray={person&&!verified?"2 1":undefined} role={unavailable?"img":"button"} tabIndex={unavailable?-1:0} aria-label={seat.floor+"階"+seat.row+"列"+seat.number+"番・"+(unavailable?"非販売席":person?(verified?"登録済み（"+(person.kind==="partner"?"パートナー":"私")+"）":"登録位置（版未確認）"):publicMode?(seat.kind==="standing"?"立見位置":"座席"):count+"回")} aria-pressed={unavailable?undefined:selected===key} onClick={()=>{if(!unavailable)pick(seat)}} onKeyDown={e=>{if(!unavailable&&(e.key==="Enter"||e.key===" ")){e.preventDefault();pick(seat)}}}><title>{seat.row+"列"+seat.number+"番・"+(unavailable?"非販売席":count+"回")}</title></path>
    {!unavailable&&(!layout.backgroundUrl||count>0||!!person)&&<text x={seat.points.reduce((n,p)=>n+p[0],0)/4} y={seat.points.reduce((n,p)=>n+p[1],0)/4+1.5} textAnchor="middle" fontSize={layout.labelFontSize||4.4} fill={count>=2?"white":"#28343f"} pointerEvents="none">{seat.number}</text>}
   </g>})}
  </svg></div>
  {selected&&publicMode&&<div aria-live="polite"><h3>{selectedSeat?.floor}階 {selectedSeat?.block&&selectedSeat.block+"ブロック "}{selectedSeat?.row}列{selectedSeat?.number}番{selectedSeat?.kind==="standing"?"（立見）":""}</h3></div>}
  {selected&&!publicMode&&<div aria-live="polite"><h3>{selected.replaceAll(":","・")} の観劇履歴（{visits.length}回）</h3>{visits.length?<ul>{visits.map(r=><li key={r.id}><Link href={"/theater-log/"+r.id}>{r.watched_on}　{r.work_title}</Link><small> ／ {r.attendees?.map(p=>p.kind==="self"?"私":p.display_name||"パートナー").join("・")} ／ {r.casts?.filter(c=>c.confirmation==="confirmed").map(c=>(c.role_name||"出演者")+"："+c.actor_name).join("、")||"キャスト未確認"}</small></li>)}</ul>:<p>この座席の確認済み観劇記録はありません。</p>}</div>}
  {(result.unmatched>0||result.unassigned>0)&&<p className={s.note}>図の版が未確認・別の版：{result.unassigned}件 ／ 図に一致しない座席：{result.unmatched}件。該当記録は推測で着色していません。</p>}
  <p className={s.note}>出典：<a href={layout.sourceUrl} target="_blank" rel="noreferrer">劇場公式座席表</a> ／ 照合元取得 {layout.checkedAt.slice(0,10)}。通路・欠番・ブロックは元図の座席座標を保持しています。</p>
 </section>;
}
