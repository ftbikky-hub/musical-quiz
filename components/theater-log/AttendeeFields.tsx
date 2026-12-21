"use client";
import {useState} from "react";
import {attendeesOf,seatLabel,type Attendance,type ResumeRecord} from "@/lib/theater-resume/model";
import {seatLayouts} from "@/lib/theater-seats/layouts";
import {matchesPerformance} from "@/lib/theater-seats/model";
const states={planned:"予定",attended:"観劇済み（本人確認）",resale:"リセール",cancelled:"キャンセル",lost:"落選",deadline:"申込締切"};
export function AttendeeFields({initial,work,theater,partnerName}:{initial?:ResumeRecord;work:string;theater:string;partnerName?:string}){
 const existing=initial?attendeesOf(initial):[];
 const [mode,setMode]=useState(existing.some(p=>p.kind==="partner")?(existing.some(p=>p.kind==="self")?"both":"partner"):"self");
 const [people,setPeople]=useState<Attendance[]>(["self","partner"].map(kind=>existing.find(p=>p.kind===kind)||{kind:kind as "self"|"partner",status:"planned",paid_amount:null}));
 const selected=people.filter(p=>mode==="both"||p.kind===mode);
 const update=(kind:string,key:string,value:string)=>setPeople(people.map(p=>p.kind===kind?{...p,[key]:key==="paid_amount"?(value===""?null:Number(value)):value}:p));
 return <fieldset><legend>観劇者とチケット</legend><label>観劇者<select aria-label="観劇者" value={mode} onChange={e=>setMode(e.target.value)}><option value="self">私だけ</option><option value="partner">パートナーだけ</option><option value="both">二人で観劇</option></select></label>
 <input type="hidden" name="attendees_json" value={JSON.stringify(selected)}/>
 {selected.map(p=><fieldset key={p.kind} className="mt-4"><legend>{p.kind==="self"?"私":p.display_name||partnerName||"パートナー"}</legend>
 <label>{p.kind==="self"?"観劇状態":"パートナーの観劇状態"}<select aria-label={p.kind==="self"?"観劇状態":"パートナーの観劇状態"} value={p.status} onChange={e=>update(p.kind,"status",e.target.value)}>{Object.entries(states).map(([v,t])=><option key={v} value={v}>{t}</option>)}</select></label>
 <div className="grid grid-cols-2 gap-3">{Object.entries({seat_floor:"座席階",seat_block:"ブロック",seat_row:"列（英字対応）",seat_number:"番号",seat_class:"席種"}).map(([key,label])=><label key={key}>{p.kind==="partner"?"パートナーの":""}{label}<input aria-label={(p.kind==="partner"?"パートナーの":"")+label} value={String(p[key as keyof Attendance]??"")} onChange={e=>update(p.kind,key,e.target.value)} maxLength={30}/></label>)}</div><p>{seatLabel(p)||p.legacy_seat||"座席未登録"}</p>
 <label>{p.kind==="partner"?"パートナーの":""}照合する公式座席図<select aria-label={(p.kind==="partner"?"パートナーの":"")+"照合する公式座席図"} value={p.seat_layout_id||""} onChange={e=>update(p.kind,"seat_layout_id",e.target.value)}><option value="">未確認</option>{seatLayouts.filter(l=>matchesPerformance(l,work,theater)).map(l=><option value={l.id} key={l.id}>{l.label}</option>)}</select></label>
 <label>{p.kind==="partner"?"パートナーの":""}実際の支払金額（円）<input type="number" min="0" max="10000000" aria-label={(p.kind==="partner"?"パートナーの":"")+"実際の支払金額（円）"} value={p.paid_amount??""} onChange={e=>update(p.kind,"paid_amount",e.target.value)}/></label>
 </fieldset>)}</fieldset>;
}
