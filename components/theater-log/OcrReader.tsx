"use client";
import Link from "next/link";
import {useEffect,useRef,useState} from "react";
import type {Worker} from "tesseract.js";
import {readTicket,readCastSheet,fillMissingTicket,type CastReading} from "@/lib/theater-resume/ocr";
import {duplicateCandidate,attendeesOf,type migrationCandidates} from "@/lib/theater-resume/model";
import type {ResumeRow} from "@/lib/theater-resume/store";
import {ResumeForm} from "./ResumeForm";
type Candidate=ReturnType<typeof migrationCandidates>[number];
export function OcrReader({rows,candidates,initialLog,works,roles,partnerName}:{partnerName?:string;rows:ResumeRow[];candidates:Candidate[];initialLog?:string;works:string[];roles:string[]}){
 const [mode,setMode]=useState("ticket"),[raw,setRaw]=useState(""),[busy,setBusy]=useState(false),[progress,setProgress]=useState(""),[error,setError]=useState(""),[preview,setPreview]=useState(""),[target,setTarget]=useState(initialLog||""),[reading,setReading]=useState<ReturnType<typeof readTicket>|null>(null),[cast,setCast]=useState<CastReading[]>([]),[selected,setSelected]=useState<number[]>([]),[draft,setDraft]=useState<ResumeRow|null>(null),[price,setPrice]=useState(false),[person,setPerson]=useState<"self"|"partner">("self");
 const worker=useRef<Worker|null>(null),serial=useRef(0);
 useEffect(()=>()=>{serial.current++;void worker.current?.terminate()},[]);
 useEffect(()=>()=>{if(preview)URL.revokeObjectURL(preview)},[preview]);
 const knownVenues=[...new Set([...rows.map(r=>r.theater||""),...candidates.map(c=>c.venue)])];
 function parse(text=raw){setDraft(null);setError("");setSelected([]);setPrice(false);if(mode==="ticket"){setReading(readTicket(text,works,knownVenues));setCast([])}else{setCast(readCastSheet(text,roles));setReading(null)}}
 async function image(file:File|undefined){
 if(!file)return;setError("");setDraft(null);setReading(null);setCast([]);setRaw("");
 if(file.size>15*1024*1024){setError("画像は15MB以内で選択してください");return}
 const token=++serial.current;let engine:Worker|null=null;setBusy(true);setProgress("画像を準備中…");
 try{
 const bitmap=await createImageBitmap(file);const scale=Math.min(1,2400/Math.max(bitmap.width,bitmap.height)),canvas=document.createElement("canvas");
 canvas.width=Math.round(bitmap.width*scale);canvas.height=Math.round(bitmap.height*scale);const c=canvas.getContext("2d");if(!c){bitmap.close();throw Error("画像を読み込めません")}c.drawImage(bitmap,0,0,canvas.width,canvas.height);bitmap.close();
 const blob=await new Promise<Blob>((resolve,reject)=>canvas.toBlob(b=>b?resolve(b):reject(Error("画像を読み込めません")),"image/png"));
 if(token!==serial.current)return;setPreview(URL.createObjectURL(blob));const {createWorker}=await import("tesseract.js");if(token!==serial.current)return;
 engine=await createWorker("jpn+eng",1,{workerPath:"/ocr-engine/worker.min.js",corePath:"/ocr-engine/core",langPath:"/ocr-engine/languages",cacheMethod:"none",logger:m=>{if(token===serial.current)setProgress(m.status==="recognizing text"?"文字を読み取り中 "+Math.round(m.progress*100)+"%":"読取エンジンを準備中…")}});
 if(token!==serial.current){await engine.terminate();return}worker.current=engine;
 const result=await engine.recognize(blob);if(token!==serial.current)return;
 setRaw(result.data.text);parse(result.data.text);setProgress("読み取り完了");
 }catch(e){if(token===serial.current)setError(e instanceof Error?e.message:"画像を読み取れません")}finally{await engine?.terminate();if(worker.current===engine)worker.current=null;if(token===serial.current)setBusy(false)}
 }
 const fields=reading?.fields;
 const possible=fields?rows.filter(r=>(!fields.work_title||r.work_title===fields.work_title)&&(!fields.watched_on||r.watched_on===fields.watched_on)&&duplicateCandidate(r,{...r,...fields})!=="different"):[];
 const planMatches=fields?candidates.filter(p=>(!fields.work_title||p.title===fields.work_title)&&(!fields.watched_on||p.date===fields.watched_on)):[];
 function review(){
 setError("");const existing=rows.find(r=>r.id===target),plan=candidates.find(c=>"source:"+c.source+":"+c.sourceId===target);
 if(mode==="cast"&&!existing){setError("キャストを追加する公演を選んでください");return}
 if(mode==="ticket"&&!target&&(possible.length||planMatches.length)){setError("一致する可能性のある記録・予定を選んでください。時刻を確認するとマチネ・ソワレを分けられます。");return}
 if(existing&&fields&&duplicateCandidate(existing,{...existing,...fields})==="different"){setError("日付・作品・公演回が一致しません。追加先を確認してください");return}
 const base:ResumeRow=existing?{...existing,casts:[...existing.casts],photos:[...existing.photos]}:{id:crypto.randomUUID(),watched_on:plan?.date||"",start_time:plan?.time||null,work_title:plan?.title||"",theater:plan?.venue||"",performance_slot:null,category:"その他",event_kind:plan?.kind==="concert"?"concert":"musical",attendance_status:plan?.suggestedStatus||"planned",source_activity_id:plan?.source==="activity"?plan.sourceId:null,source_plan_id:plan?.sourcePlanId,seat:null,casts:[],photos:[]};
 let result=fields?fillMissingTicket(base,fields) as ResumeRow:base;
 if(mode==="ticket"){
 const people=attendeesOf(result).map(p=>({...p}));
 let ticket=people.find(p=>p.kind===person);if(!ticket){ticket={kind:person,status:"planned"};people.push(ticket)}
 for(const key of ["seat_floor","seat_row","seat_number","seat_class"] as const)if(!ticket[key]&&fields?.[key])ticket[key]=fields[key];
 if(price&&reading?.faceAmount!=null&&ticket.paid_amount==null)ticket.paid_amount=reading.faceAmount;
 result={...result,attendees:people};
 }else{
 const chosen=cast.filter((c,i)=>selected.includes(i)&&!c.pending);
 const principal=chosen.filter(c=>!/アンサンブル|クワイヤ|コーラス/u.test(c.role_name));if(new Set(principal.map(c=>c.role_name)).size!==principal.length){setError("同じ役の出演者候補は1人を選んでください");return}
 const rolesToReplace=new Set(chosen.map(c=>c.role_name));
 result={...result,casts:[...result.casts.filter(c=>!rolesToReplace.has(c.role_name||"")), ...chosen.map((c,i)=>({id:"ocr-"+i,actor_name:c.actor_name,role_name:c.role_name,source_kind:"manual",confirmation:"planned"}))]};
 }
 setDraft(result);
 }
 return <><Link href="/theater-log">← 私の観劇履歴書</Link><h1 className="text-2xl font-serif my-5">撮影・貼り付けで記録</h1>
 <div className="flex gap-3"><button disabled={busy} aria-pressed={mode==="ticket"} onClick={()=>{setMode("ticket");setDraft(null);setReading(null);setCast([])}}>チケット</button><button disabled={busy} aria-pressed={mode==="cast"} onClick={()=>{setMode("cast");setDraft(null);setReading(null);setCast([])}}>キャスト表</button></div>
 <label className="block my-4">撮影する<input aria-label="撮影する" type="file" accept="image/*" capture="environment" disabled={busy} onChange={e=>void image(e.target.files?.[0])}/></label>
 <label className="block my-4">画像を選ぶ<input aria-label="画像を選ぶ" type="file" accept="image/*" disabled={busy} onChange={e=>void image(e.target.files?.[0])}/></label>
 <p className="text-sm">画像は端末内で読み取り、この画面を離れると破棄します。記念写真には登録しません。</p>
 {preview&&<div>{/* Blob image stays on this device. */}{/* eslint-disable-next-line @next/next/no-img-element */}<img src={preview} alt="読取用画像" style={{maxHeight:180,maxWidth:"100%"}}/></div>}
 {busy&&<button onClick={()=>{serial.current++;void worker.current?.terminate();worker.current=null;setBusy(false);setProgress("中止しました")}}>読取を中止</button>}<p role="status">{progress}</p>{error&&<p role="alert">{error}</p>}
 <label className="block my-4">購入メール・チケット情報・読取テキスト<textarea aria-label="購入メール・チケット情報・読取テキスト" className="block w-full border p-3 min-h-40" value={raw} onChange={e=>{setRaw(e.target.value);setDraft(null)}}/></label><button disabled={busy||!raw.trim()} onClick={()=>parse()}>入力内容を解析</button>
 {(reading||cast.length>0)&&<section className="my-5 border p-4"><label>追加入力する公演<select aria-label="追加入力する公演" className="block w-full border p-2" value={target} onChange={e=>{setTarget(e.target.value);setDraft(null)}}><option value="">新しい記録（チケットのみ）</option>{(mode==="cast"?rows:possible).map(r=><option value={r.id} key={r.id}>{r.watched_on} {r.start_time?.slice(0,5)} {r.work_title}</option>)}{planMatches.map(p=><option value={"source:"+p.source+":"+p.sourceId} key={p.source+":"+p.sourceId}>{p.date} {p.time} {p.title}（予定・行動記録）</option>)}</select></label>
 {mode==="ticket"&&<><label>チケットの観劇者<select aria-label="チケットの観劇者" value={person} onChange={e=>setPerson(e.target.value as "self"|"partner")}><option value="self">私</option><option value="partner">パートナー</option></select></label>{reading?.issues.map(t=><p key={t}>{t}</p>)}{reading?.faceAmount!=null&&<label className="block"><input type="checkbox" checked={price} onChange={e=>setPrice(e.target.checked)}/>券面の {reading.faceAmount.toLocaleString("ja-JP")}円を、未入力の実支払額として使う（支払額を確認済み）</label>}</>}
 {cast.map((c,i)=><label className="block py-2" key={i}><input type="checkbox" disabled={c.pending} checked={selected.includes(i)} onChange={e=>setSelected(e.target.checked?[...selected,i]:selected.filter(n=>n!==i))}/>{c.role_name} ／ {c.actor_name} {c.note} {c.pending&&"（未確定）"}</label>)}
 <button className="block bg-slate-900 text-white p-3 mt-4" onClick={review}>登録内容を確認・修正</button></section>}
 {draft&&<section className="mt-6"><h2 className="font-serif text-xl">保存前の確認</h2><ResumeForm key={JSON.stringify(draft)} initial={draft} partnerName={partnerName}/></section>}
 </>;
}
