"use client";
import {useState,useTransition,type FormEvent} from "react";
import {saveResume} from "@/app/theater-log/resume-actions";
import {categories,type ResumeRecord} from "@/lib/theater-resume/model";
import {CatalogFields} from "./CatalogFields";
import {AttendeeFields} from "./AttendeeFields";
import {PhotoUploader,type PhotoFormItem} from "./PhotoUploader";
import type {ResumeRow} from "@/lib/theater-resume/store";
export function ResumeForm({initial,partnerName}:{initial?:ResumeRow;partnerName?:string}){
 const [work,setWork]=useState(initial?.work_title||"");
 const [theater,setTheater]=useState(initial?.theater||"");
 const [id]=useState(()=>initial?.id||crypto.randomUUID());
 const [pending,start]=useTransition(),[error,setError]=useState(""),[verified,setVerified]=useState(false);
 const [cast,setCast]=useState(()=>(initial?.casts.filter(c=>c.source_kind==="manual"||c.confirmation==="confirmed")||[]).map(c=>({actor_name:c.actor_name,role_name:c.role_name||""})));
 const [photos,setPhotos]=useState<PhotoFormItem[]>(()=>initial?.photos.map(p=>({key:p.id,existingId:p.id,storagePath:p.storage_path,previewUrl:"/theater-log/photo/"+p.id,caption:p.caption||"",uploading:false}))||[]);
 function submit(e:FormEvent<HTMLFormElement>){
  e.preventDefault();setError("");
  if(photos.some(p=>p.uploading)){setError("写真のアップロード完了をお待ちください");return}
  const form=new FormData(e.currentTarget);form.set("photos_json",JSON.stringify(photos.map(p=>({storage_path:p.storagePath,caption:p.caption}))));
  start(async()=>{try{await saveResume(form)}catch(err){setError(err instanceof Error?err.message:"保存できません")}});
 }
 const field=(name:keyof ResumeRecord,label:string,type="text")=><label>{label}<input name={name} type={type} defaultValue={String(initial?.[name]??"")} required={["watched_on","work_title"].includes(name)}/></label>;
 return <form onSubmit={submit} className="resume-form space-y-5">
  <input type="hidden" name="id" value={id}/><input type="hidden" name="legacy_seat" value={initial?.seat||""}/>
  <input type="hidden" name="source_activity_id" value={initial?.source_activity_id||""}/><input type="hidden" name="source_plan_id" value={initial?.source_plan_id||""}/>
  {error&&<p role="alert">{error}</p>}
  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
   {field("watched_on","観劇日","date")}{field("start_time","開演時刻","time")}
   <label>公演回<select aria-label="公演回" name="performance_slot" defaultValue={initial?.performance_slot||""}><option value="">未確認</option><option value="matinee">マチネ</option><option value="soiree">ソワレ</option><option value="other">その他</option></select></label>
   <CatalogFields work={work} theater={theater} onWork={setWork} onTheater={setTheater} workId={initial?.catalog_work_id} theaterId={initial?.catalog_theater_id}/>
   <label>カテゴリー<select aria-label="カテゴリー" name="category" defaultValue={initial?.category||"その他"}>{categories.map(c=><option key={c}>{c}</option>)}</select></label>
   <label>公演種別<select aria-label="公演種別" name="event_kind" defaultValue={initial?.event_kind||"musical"}><option value="musical">ミュージカル</option><option value="concert">コンサート</option><option value="play">舞台</option><option value="other">その他</option></select></label>
  </div>
  <label>公演の記念日<select name="occasion" aria-label="公演の記念日" defaultValue={initial?.occasion||""}><option value="">指定なし</option><option value="opening">初日（本人確認）</option><option value="closing">千秋楽（本人確認）</option><option value="both">初日・千秋楽（本人確認）</option></select></label>
  <AttendeeFields partnerName={partnerName} initial={initial} work={work} theater={theater}/>
  <fieldset><legend>自分で確認したキャスト</legend>
   <p>未確認の候補や週間予定は、この欄へ自動で確定登録しません。</p>
   {cast.map((c,i)=><div key={i} className="grid grid-cols-2 gap-2"><input name="role_name" aria-label="役名" placeholder="役名" value={c.role_name} onChange={e=>setCast(cast.map((r,n)=>n===i?{...r,role_name:e.target.value}:r))}/><input name="actor_name" aria-label="出演者名" placeholder="出演者" value={c.actor_name} onChange={e=>setCast(cast.map((r,n)=>n===i?{...r,actor_name:e.target.value}:r))}/></div>)}
   <button type="button" onClick={()=>setCast([...cast,{actor_name:"",role_name:""}])}>＋ 出演者を追加</button>
   <label className="flex gap-2"><input type="checkbox" checked={verified} onChange={e=>setVerified(e.target.checked)} name="replace_casts" value="yes"/>公演回と出演者を本人確認し、この内容でキャストを保存する</label>
  </fieldset>
  <fieldset><legend>記念写真</legend><PhotoUploader logId={id} initialPhotos={initial?.photos.map(p=>({...p,caption:p.caption||""}))||[]} onPhotosChange={setPhotos}/></fieldset>
  <button disabled={pending} className="rounded-lg bg-slate-900 text-white px-6 py-3">{pending?"保存中…":"履歴書に保存"}</button>
  <style jsx global>{`.resume-form input:not([type=checkbox]):not([type=hidden]),.resume-form select{display:block;width:100%;padding:.65rem;border:2px solid #9a896b;border-radius:.65rem;background:#fffdf8;min-height:44px}.resume-form label{font-size:.85rem}.resume-form legend{font-weight:600;margin-bottom:.7rem}.resume-form fieldset{border:1px solid #d5c8ae;border-radius:1rem;padding:1rem}.resume-form small,.resume-form p{color:#625d51;font-size:.8rem;margin:.6rem 0} .resume-form input:focus-visible,.resume-form select:focus-visible,.resume-form button:focus-visible{outline:3px solid #a8731e;outline-offset:2px}.resume-form input[type=checkbox]{width:20px;height:20px;accent-color:#142333}.resume-form button{min-height:44px;padding:.65rem .9rem;border:1px solid #8d7952}.resume-form [role=alert]{background:#fff0ed;border:2px solid #a34132;padding:12px;color:#75291e}`}</style>
 </form>;
}
