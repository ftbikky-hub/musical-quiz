"use client";
import {useSyncExternalStore,useState,useTransition} from "react";
import {saveSeats} from "@/app/theater-seats/actions";
import {OfficialSeatMap} from "./OfficialSeatMap";
import {matchesPerformance,seatKey,type SeatLayout} from "@/lib/theater-seats/model";
import {seatLabel,type Attendance} from "@/lib/theater-resume/model";
import type {SeatContext} from "@/lib/theater-seats/context";
const subscribeReady=()=>()=>{};
export function TicketSeatPicker({context,layouts,today}:{context:SeatContext;layouts:SeatLayout[];today:string}){
 const ready=useSyncExternalStore(subscribeReady,()=>true,()=>false);
 const options=layouts.filter(l=>matchesPerformance(l,context.work,context.theater)&&(!l.validFrom||context.date>=l.validFrom)&&(!l.validTo||context.date<=l.validTo));
 const [layoutId,setLayout]=useState(options.find(l=>l.id===context.people[0]?.seat_layout_id)?.id||options[0]?.id||""),[people,setPeople]=useState<Attendance[]>(context.people),[mode,setMode]=useState(context.people.length===2?"both":context.people[0]?.kind||"self"),[active,setActive]=useState<"self"|"partner">(context.people[0]?.kind||"self"),[confirmed,setConfirmed]=useState(false),[pending,start]=useTransition(),[message,setMessage]=useState(""),[error,setError]=useState("");
 const chosen=(mode==="both"?["self","partner"]:[mode]).map(kind=>people.find(p=>p.kind===kind)||{kind:kind as "self"|"partner",status:"planned" as const});
 if(!options.length)return <section><h2>この公演の座席図</h2><p role="status">この作品・劇場に一致する対話座席図は準備中です。登録済みの座席情報は保持しています。</p><a href="/theater-seats">公式座席図の一覧を見る</a></section>;
 return <section className="seat-ticket"><h2>{context.work}</h2><p>{context.date} ／ {context.theater}</p>{context.warning&&<p role="status">{context.warning}</p>}
 <label>登録する座席<select disabled={!ready||pending} aria-label="登録する座席" value={mode} onChange={e=>{setMode(e.target.value);if(e.target.value!=="both")setActive(e.target.value as "self"|"partner")}}><option value="self">私だけ</option><option value="partner">パートナーだけ</option><option value="both">二人で観劇</option></select></label>
 {chosen.map(p=><button type="button" disabled={!ready||pending} key={p.kind} aria-pressed={active===p.kind} onClick={()=>setActive(p.kind)}>{p.kind==="self"?"私":"パートナー"}：{seatLabel(p)||"座席を選択"}</button>)}
 <p>次にタップした席を「{active==="self"?"私":"パートナー"}」へ設定します。金色が私、紫色がパートナーです。破線は版未確認の登録位置です。</p>
 <OfficialSeatMap rows={[]} today={today} layouts={options} initialLayoutId={layoutId} publicMode highlighted={people}
 onLayoutChange={id=>{setLayout(id);setConfirmed(false)}}
 onSeatSelect={(seat,id)=>{setLayout(id);setPeople(current=>{const updated={...(current.find(p=>p.kind===active)||{kind:active,status:"planned" as const}),seat_floor:seat.floor,seat_row:seat.row,seat_number:seat.number,seat_block:seat.block,seat_layout_id:id};return [...current.filter(p=>p.kind!==active),updated]});setMessage("");setError("")}}/>
 <label><input type="checkbox" checked={confirmed} onChange={e=>{setConfirmed(e.target.checked);if(e.target.checked){const l=options.find(l=>l.id===layoutId);setPeople(current=>current.map(p=>l?.seats.some(s=>seatKey(s.floor,s.row,s.number)===seatKey(p.seat_floor||"",p.seat_row||"",p.seat_number||""))?{...p,seat_layout_id:layoutId}:p))}}}/> この公演の座席図の版を確認しました</label>
 <button type="button" disabled={!ready||pending||!confirmed||chosen.some(p=>!p.seat_number||p.seat_layout_id!==layoutId)} onClick={()=>{setError("");start(async()=>{try{const form=new FormData();form.set("target",context.target);form.set("id",context.id);form.set("layout",layoutId);form.set("confirmed","yes");form.set("seats",JSON.stringify(chosen));const result=await saveSeats(form);setMessage(result.message)}catch(e){setError(e instanceof Error?e.message:"保存できません")}})}}>{pending?"保存中…":"選択した座席を保存"}</button>
 {message&&<p role="status">{message}</p>}{error&&<p role="alert">{error}</p>}
 <style jsx>{`.seat-ticket{background:#fffdf8;padding:16px;border:1px solid #c6b899}.seat-ticket>button,.seat-ticket select{padding:12px;border:2px solid #9a896b;min-height:44px;margin:6px}.seat-ticket [aria-pressed=true]{background:#172839;color:white}.seat-ticket button:disabled,.seat-ticket select:disabled{opacity:.5;cursor:not-allowed}.seat-ticket>label{display:block;margin:12px 0}.seat-ticket input{width:20px;height:20px;accent-color:#172839}.seat-ticket [role=alert]{color:#8c3025}`}</style>
 </section>;
}
