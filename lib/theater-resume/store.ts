import "server-only";
import {supabaseAdmin} from "@/lib/supabase/admin";
import {getCurrentJournalMember} from "@/lib/journal-members";
import {castForPerformance,migrationCandidates,nameKey,venueKey,type ResumeRecord,type ActivitySource,type PlanSource} from "./model";
import type {CurrentSheet} from "@/lib/weekly-cast/model";
export type ResumeRow=Omit<ResumeRecord,"casts"> & {seat:string|null;photos:{id:string;storage_path:string;caption:string|null}[];casts:{id:string;actor_name:string;role_name:string|null;confirmation:string;source_kind:string}[]};
export async function resumeStore(){
 const member=await getCurrentJournalMember();
 if(!member)throw new Error("ログインが必要です");
 if(!supabaseAdmin)throw new Error("保存用DBに接続できません");
 return {db:supabaseAdmin,userId:member.id,member};
}
export async function listResume(){
 const {db,userId}=await resumeStore();const rows:ResumeRow[]=[];
 for(let from=0;;from+=500){
  const r=await db.from("theater_logs").select("*,casts:theater_log_casts(*),photos:theater_log_photos(*)").eq("user_id",userId).order("watched_on",{ascending:false}).order("id").range(from,from+499);
  if(r.error)throw new Error("観劇履歴書を取得できません");
  const ids=r.data.map(l=>l.id);
  const tickets=ids.length?await db.from("theater_log_attendees").select("*,person:theater_journal_people(kind,display_name)").eq("owner_id",userId).in("log_id",ids):{data:[],error:null};
  if(tickets.error)throw new Error("観劇者情報を取得できません");
  const links=ids.length?await db.from("theater_log_sources").select("log_id,source_kind,source_id").eq("owner_id",userId).in("log_id",ids):{data:[],error:null};
  if(links.error)throw new Error("関連記録を取得できません");
  const catalogIds=[...new Set(r.data.flatMap(l=>[l.catalog_work_id,l.catalog_theater_id]).filter(Boolean))];
  const catalog=catalogIds.length?await db.from("theater_catalog_entries").select("id,name").in("id",catalogIds):{data:[],error:null};
  if(catalog.error)throw new Error("作品・劇場の名称を取得できません");
  rows.push(...(r.data as ResumeRow[]).map(row=>({...row,work_title:catalog.data?.find(e=>e.id===row.catalog_work_id)?.name||row.work_title,theater:catalog.data?.find(e=>e.id===row.catalog_theater_id)?.name||row.theater,source_refs:(links.data||[]).filter(l=>l.log_id===row.id),attendees:(tickets.data||[]).filter(p=>p.log_id===row.id).map(p=>({...p,kind:p.person.kind,display_name:p.person.display_name}))})));if(r.data.length<500)break;
 }
 return rows;
}
async function sources(){
 const {db,userId}=await resumeStore();
 async function all(table:string,columns:string){
  const rows:Record<string,unknown>[]=[];
  for(let from=0;;from+=500){const r=await db.from(table).select(columns).eq("user_id",userId).order("id").range(from,from+499);
   if(r.error)throw new Error("元データを取得できません");
   rows.push(...r.data as unknown as Record<string,unknown>[]);if(r.data.length<500)break;}
  return rows;
 }
 const [activity,plans]=await Promise.all([all("activity_records","id,kind,date,time,title,venue,source_plan_id"),all("personal_plans","id,kind,status,date,time,title,venue")]);
 return {activity:activity as unknown as ActivitySource[],plans:plans as unknown as PlanSource[]};
}
export async function resumeCandidates(rows:ResumeRow[],today:string){
 const {activity,plans}=await sources();return migrationCandidates(activity,plans,rows,today);
}
export async function enrichResumeCast(row:ResumeRow,session?:Awaited<ReturnType<typeof resumeStore>>){
 if(row.category!=="劇団四季"||!row.theater)return;
 const {db,userId}=session??await resumeStore();
 const wc=await db.from("wc_current").select("*").eq("work",row.work_title).lte("starts",row.watched_on).gte("ends",row.watched_on);
 if(wc.error)throw new Error("キャスト候補を取得できません");
 const sheets=(wc.data as CurrentSheet[]).filter(s=>venueKey(s.theater)===venueKey(row.theater!));
 const actual=sheets.filter(s=>s.kind==="actual");
 let resolved=actual.length===1?castForPerformance(actual[0],row):[];
 let automatic: {role_name:string;actors:string[];source_kind:string;confirmation:string;source_ref:string;sort_order:number}[]=resolved.map((r,i)=>({
  role_name:r.role||r.category,actors:r.actors,source_kind:"actual",confirmation:r.confirmation,source_ref:actual[0].url,sort_order:i,
 }));
 // Historical entries require all four identities, including the exact matinee/soiree.
 if(!automatic.length&&row.performance_slot&&row.performance_slot!=="other"){
  const [works,theaters]=await Promise.all([db.from("shiki_works").select("id,title"),db.from("shiki_theaters").select("id,name")]);
  if(works.error||theaters.error)throw new Error("作品・劇場の照合に失敗しました");
  const wm=works.data.filter(w=>nameKey(w.title)===nameKey(row.work_title));
  const tm=theaters.data.filter(t=>venueKey(t.name)===venueKey(row.theater!));
  if(wm.length===1&&tm.length===1){
   const perf=await db.from("cast_performances").select("id").eq("work_id",wm[0].id).eq("theater_id",tm[0].id).eq("performance_date",row.watched_on).eq("session",row.performance_slot==="matinee"?"マチネ":"ソワレ");
   if(perf.error)throw new Error("過去キャストの照合に失敗しました");
   if(perf.data.length===1){
    const cast=await db.from("cast_appearances").select("role:cast_roles(role_name),performer:cast_performers(name)").eq("performance_id",perf.data[0].id);
    if(cast.error)throw new Error("過去キャストを取得できません");
    const groups=new Map<string,string[]>();
    for(const item of cast.data as unknown as {role:{role_name:string};performer:{name:string}}[]){
     if(item.role&&item.performer){const k=item.role.role_name;groups.set(k,[...(groups.get(k)||[]),item.performer.name]);}
    }
    automatic=[...groups].filter(([role,actors])=>actors.length===1||/アンサンブル|クワイヤ/u.test(role)).map(([role,actors],i)=>({
     role_name:role,actors,source_kind:"history",confirmation:row.attendance_status==="attended"?"confirmed":"planned",source_ref:"cast_performances:"+perf.data[0].id,sort_order:i,
    }));
   }
  }
 }
 if(!automatic.length){
  const weekly=sheets.filter(s=>s.kind==="weekly");
  if(weekly.length===1){resolved=castForPerformance(weekly[0],row);automatic=resolved.filter(r=>r.confirmation==="planned").map((r,i)=>({
   role_name:r.role||r.category,actors:r.actors,source_kind:"weekly",confirmation:"planned",source_ref:weekly[0].url,sort_order:i,
  }));}
 }
 if(automatic.length){
  const result=await db.rpc("fill_resume_casts",{p_user_id:userId,p_log_id:row.id,p_context:row,p_rows:automatic});
  if(result.error)throw new Error("キャストの補完結果を保存できません");
 }
 return resolved;
}

export async function journalPartnerName(){
 const {db,userId}=await resumeStore();
 const r=await db.from("theater_journal_people").select("display_name").eq("owner_id",userId).eq("kind","partner").maybeSingle();
 if(r.error)throw new Error("観劇者の表示名を取得できません");
 return r.data?.display_name||"パートナー";
}
