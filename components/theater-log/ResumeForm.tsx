"use client";
import {useState,useTransition,type FormEvent} from "react";
import {saveResume} from "@/app/theater-log/resume-actions";
import {categories,seatLabel,type ResumeRecord} from "@/lib/theater-resume/model";
import {seatLayouts} from "@/lib/theater-seats/layouts";
import {matchesPerformance} from "@/lib/theater-seats/model";
import {PhotoUploader,type PhotoFormItem} from "./PhotoUploader";
import type {ResumeRow} from "@/lib/theater-resume/store";
export function ResumeForm({initial}:{initial?:ResumeRow}){
 const [work,setWork]=useState(initial?.work_title||"");
 const [theater,setTheater]=useState(initial?.theater||"");
 const [layoutId,setLayoutId]=useState(initial?.seat_layout_id||"");
 const [id]=useState(()=>initial?.id||crypto.randomUUID());
 const [pending,start]=useTransition(),[error,setError]=useState(""),[verified,setVerified]=useState(false);
 const [seat,setSeat]=useState({seat_floor:initial?.seat_floor||"",seat_row:initial?.seat_row||"",seat_number:initial?.seat_number||"",seat_class:initial?.seat_class||""});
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
  {error&&<p role="alert">{error}</p>}
  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
   {field("watched_on","観劇日","date")}{field("start_time","開演時刻","time")}
   <label>公演回<select aria-label="公演回" name="performance_slot" defaultValue={initial?.performance_slot||""}><option value="">未確認</option><option value="matinee">マチネ</option><option value="soiree">ソワレ</option><option value="other">その他</option></select></label>
   <label>観劇状態<select aria-label="観劇状態" name="attendance_status" defaultValue={initial?.attendance_status||"planned"}>
    <option value="planned">予定</option><option value="attended">観劇済み（本人確認）</option><option value="resale">リセール</option><option value="cancelled">キャンセル</option><option value="lost">落選</option><option value="deadline">申込締切</option></select></label>
   <label>作品名<input name="work_title" value={work} required onChange={e=>{setWork(e.target.value);setLayoutId("")}}/></label><label>劇場名<input name="theater" value={theater} onChange={e=>{setTheater(e.target.value);setLayoutId("")}}/></label>
   <label>カテゴリー<select aria-label="カテゴリー" name="category" defaultValue={initial?.category||"その他"}>{categories.map(c=><option key={c}>{c}</option>)}</select></label>
   <label>公演種別<select aria-label="公演種別" name="event_kind" defaultValue={initial?.event_kind||"musical"}><option value="musical">ミュージカル</option><option value="concert">コンサート</option><option value="play">舞台</option><option value="other">その他</option></select></label>
  </div>
  <fieldset><legend>座席とチケット</legend><div className="grid grid-cols-2 gap-3">{Object.entries({seat_floor:"座席階",seat_row:"列（英字対応）",seat_number:"番号",seat_class:"席種"}).map(([key,label])=><label key={key}>{label}<input name={key} value={seat[key as keyof typeof seat]} onChange={e=>setSeat({...seat,[key]:e.target.value})}/></label>)}</div><p>{seatLabel(seat)||initial?.seat||"座席未登録"}</p><label>照合する公式座席図<select aria-label="照合する公式座席図" name="seat_layout_id" value={layoutId} onChange={e=>setLayoutId(e.target.value)}><option value="">未確認（座席マップに着色しない）</option>{seatLayouts.filter(l=>matchesPerformance(l,work,theater)).map(l=><option key={l.id} value={l.id}>{l.label}</option>)}</select></label>{layoutId&&<p><a href={seatLayouts.find(l=>l.id===layoutId)?.sourceUrl} target="_blank" rel="noreferrer">公式座席表を確認</a>。日時・作品・座席構成が一致する版を選んでください。</p>}{field("paid_amount","実際の支払金額（円）","number")}<small>参考価格とは分けて集計します。未入力は0円として扱いません。</small></fieldset>
  <fieldset><legend>自分で確認したキャスト</legend>
   <p>未確認の候補や週間予定は、この欄へ自動で確定登録しません。</p>
   {cast.map((c,i)=><div key={i} className="grid grid-cols-2 gap-2"><input name="role_name" aria-label="役名" placeholder="役名" value={c.role_name} onChange={e=>setCast(cast.map((r,n)=>n===i?{...r,role_name:e.target.value}:r))}/><input name="actor_name" aria-label="出演者名" placeholder="出演者" value={c.actor_name} onChange={e=>setCast(cast.map((r,n)=>n===i?{...r,actor_name:e.target.value}:r))}/></div>)}
   <button type="button" onClick={()=>setCast([...cast,{actor_name:"",role_name:""}])}>＋ 出演者を追加</button>
   <label className="flex gap-2"><input type="checkbox" checked={verified} onChange={e=>setVerified(e.target.checked)} name="replace_casts" value="yes"/>公演回と出演者を本人確認し、この内容でキャストを保存する</label>
  </fieldset>
  <fieldset><legend>記念写真</legend><PhotoUploader logId={id} initialPhotos={initial?.photos.map(p=>({...p,caption:p.caption||""}))||[]} onPhotosChange={setPhotos}/></fieldset>
  <button disabled={pending} className="rounded-lg bg-violet-900 text-white px-6 py-3">{pending?"保存中…":"履歴書に保存"}</button>
  <style jsx>{`input:not([type=checkbox]),select{display:block;width:100%;padding:.65rem;border:1px solid #ddd6ed;border-radius:.65rem;background:white}label{font-size:.85rem}legend{font-weight:600;margin-bottom:.7rem}fieldset{border:1px solid #e6e0f2;border-radius:1rem;padding:1rem}small,p{color:#696076;font-size:.8rem;margin:.6rem 0}`}</style>
 </form>;
}
