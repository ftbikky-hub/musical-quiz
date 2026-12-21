"use server";
import {redirect} from "next/navigation";
import {revalidatePath} from "next/cache";
import {resumeStore,listResume,resumeCandidates,enrichResumeCast} from "@/lib/theater-resume/store";
import {categories,kinds,statuses,validDay,normalizeTime,money,seatLabel,nameKey,validateAttendeeSeats,type Attendance} from "@/lib/theater-resume/model";
import {seatLayouts} from "@/lib/theater-seats/layouts";
import {matchesPerformance} from "@/lib/theater-seats/model";
import {tokyoDay} from "@/lib/weekly-cast/model";
export async function saveResume(form:FormData){
 const {db,userId}=await resumeStore();
 const text=(key:string,max=300)=>{const s=String(form.get(key)||"").trim();if(s.length>max)throw new Error("入力内容が長すぎます");return s;};
 const date=text("watched_on");if(!validDay(date))throw new Error("観劇日を確認してください");
 const attendees:Attendance[]=JSON.parse(text("attendees_json",8000)||"[]");
 if(!Array.isArray(attendees)||attendees.length<1||attendees.length>2||new Set(attendees.map(p=>p.kind)).size!==attendees.length)throw new Error("観劇者を確認してください");
 for(const p of attendees){
  if(!["self","partner"].includes(p.kind)||!statuses.includes(p.status))throw new Error("観劇者と状態を確認してください");
  p.paid_amount=money(p.paid_amount);
  for(const key of ["seat_floor","seat_block","seat_row","seat_number","seat_class"] as const)if(p[key]&&String(p[key]).length>30)throw new Error("座席の入力が長すぎます");
  if(p.seat_layout_id&&!seatLayouts.some(l=>l.id===p.seat_layout_id&&matchesPerformance(l,text("work_title"),text("theater"))))throw new Error("劇場と座席図の版を確認してください");
 }
 validateAttendeeSeats(attendees);
 const category=text("category"),kind=text("event_kind"),status=attendees.some(p=>p.status==="attended")?"attended":attendees.some(p=>p.status==="planned")?"planned":attendees[0].status,slot=text("performance_slot");
 if(!categories.some(c=>c===category)||!kinds.some(k=>k===kind)||!statuses.some(s=>s===status)||!["","matinee","soiree","other"].includes(slot))throw new Error("分類・状態を確認してください");
 const id=text("id")||crypto.randomUUID();
 if(!/^[a-f0-9-]{36}$/i.test(id))throw new Error("記録IDが不正です");
 const seat={seat_floor:text("seat_floor",20),seat_row:text("seat_row",20),seat_number:text("seat_number",20),seat_class:text("seat_class",30)};
 const doc:Record<string,unknown>={id,watched_on:date,start_time:normalizeTime(text("start_time")),performance_slot:slot||null,
  work_title:text("work_title"),theater:text("theater")||null,category,event_kind:kind,attendance_status:status,
  attendees,...seat,seat:seatLabel(seat)||text("legacy_seat"),paid_amount:money(form.get("paid_amount")),seat_layout_id:text("seat_layout_id",100)||null};
 if(doc.seat_layout_id&&!seatLayouts.some(l=>l.id===doc.seat_layout_id&&matchesPerformance(l,String(doc.work_title),String(doc.theater||""))))throw new Error("劇場と座席図の版を確認してください");
 for(const key of ["source_activity_id","source_plan_id"])if(form.has(key)){
 const value=text(key);if(value&&!/^[a-f0-9-]{36}$/i.test(value))throw new Error("関連記録IDが不正です");doc[key]=value||null;
 }
 const occasion=text("occasion");if(!["","opening","closing","both"].includes(occasion))throw new Error("公演の記念日を確認してください");doc.occasion=occasion||null;
 if(!doc.work_title)throw new Error("作品名を入力してください");
 const roles=form.getAll("role_name"),actors=form.getAll("actor_name");
 if(form.get("replace_casts")==="yes"){
  if(actors.some(a=>/未定|未確認/u.test(String(a))))throw new Error("未定・未確認の出演者は確定登録できません");
  doc.casts=actors.map((actor,i)=>({actor_name:String(actor).trim(),role_name:String(roles[i]||"").trim(),sort_order:i}));
 }
 // The form sends only owned photo references; RPC checks the path and log identity transactionally.
 if(form.has("photos_json")){
  const raw=text("photos_json",16000);doc.photos=JSON.parse(raw||"[]");
 }
 const result=await db.rpc("save_theater_visit",{p_user_id:userId,p_doc:doc});
 if(result.error?.message.includes("Confirm cast"))throw new Error("公演の日時・作品・劇場を変える場合は、キャストを確認し直して確認欄にチェックしてください。");
 if(result.error)throw new Error(result.error.code==="23505"?"同じ公演の記録候補があります。既存の記録を開いて追加入力してください。":"保存できません。入力内容とDBの設定を確認してください。");
 const rows=await listResume(),row=rows.find(r=>r.id===result.data);
 if(row)try{await enrichResumeCast(row)}catch{ /* Saved manual data remains; the detail page offers retry. */ }
 revalidatePath("/theater-log");redirect("/theater-log/"+result.data);
}
export async function importResume(form:FormData){
 const ids=form.getAll("source").map(String);if(!ids.length||ids.length>100)throw new Error("取り込む候補を選んでください");
 const session=await resumeStore(),{db,userId}=session,rows=await listResume(),imported=new Set<string>();
 const candidates=await resumeCandidates(rows,tokyoDay());
 const works=await db.from("shiki_works").select("title");if(works.error)throw new Error("作品を確認できません");
 const shiki=new Set(works.data.map(w=>nameKey(w.title)));
 for(const key of [...new Set(ids)]){
  const candidate=candidates.find(c=>c.source+":"+c.sourceId===key);if(!candidate)continue;
  const doc={id:crypto.randomUUID(),watched_on:candidate.date,start_time:candidate.time,performance_slot:null,
   work_title:candidate.title,theater:candidate.venue||null,event_kind:candidate.kind==="concert"?"concert":"musical",
   category:shiki.has(nameKey(candidate.title))?"劇団四季":"その他",attendance_status:candidate.suggestedStatus,
   source_activity_id:candidate.source==="activity"?candidate.sourceId:null,source_plan_id:candidate.sourcePlanId};
  const result=await db.rpc("save_theater_visit",{p_user_id:userId,p_doc:doc});
  if(result.error)throw new Error(result.error.code==="23505"?"同日の記録との重複候補があります。登録済みの記録を確認してください。完了分は再登録されません。":"取り込みを完了できませんでした。完了分は再登録されません。");
  if(doc.category==="劇団四季")imported.add(result.data);
 }
 let failed=false;
 if(imported.size)for(const row of (await listResume()).filter(r=>imported.has(r.id))){
  try{await enrichResumeCast(row,session)}catch{failed=true}
 }
 revalidatePath("/theater-log");redirect("/theater-log"+(failed?"?castUpdate=pending":""));
}
export async function confirmResume(form:FormData){
 const {db,userId}=await resumeStore(),id=String(form.get("id")||"");
 const rows=await listResume(),row=rows.find(r=>r.id===id);
 if(!row||row.watched_on>tokyoDay())throw new Error("観劇後に確認してください");
 const result=await db.rpc("save_theater_visit",{p_user_id:userId,p_doc:{...row,attendees:row.attendees?.filter(p=>p.active!==false).map(p=>({...p,status:p.status==="planned"?"attended":p.status})),casts:undefined,photos:undefined,attendance_status:"attended"}});
 if(result.error)throw new Error("観劇済みを保存できません");
 try{await enrichResumeCast({...row,attendance_status:"attended"})}catch{}
 revalidatePath("/theater-log");redirect("/theater-log");
}
export async function refreshResumeCast(form:FormData){
 const row=(await listResume()).find(r=>r.id===String(form.get("id")||""));
 if(!row)throw new Error("記録が見つかりません");
 await enrichResumeCast(row);revalidatePath("/theater-log/"+row.id);redirect("/theater-log/"+row.id);
}

export async function renamePartner(form:FormData){
 const {db,userId}=await resumeStore(),name=String(form.get("partner_name")||"").trim();
 if(!name||name.length>40)throw new Error("表示名は1〜40文字で入力してください");
 const result=await db.rpc("rename_journal_partner",{p_user_id:userId,p_name:name});
 if(result.error)throw new Error("表示名を保存できません");
 revalidatePath("/theater-log");redirect("/theater-log");
}
