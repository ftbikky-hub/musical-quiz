import "server-only";
import {resumeStore,listResume,resumeCandidates,enrichResumeCast} from "./store";
import {journalCatalog} from "./catalog-store";
import {exactCatalog} from "./catalog";
import {tokyoDay} from "../weekly-cast/model";
import {nameKey} from "./model";
export type ImportItem={source:string;status:"success"|"skipped"|"failed";id?:string;message?:string};
export async function importResumeChunk(keys:string[]):Promise<ImportItem[]>{
 if(!Array.isArray(keys)||keys.length<1||keys.length>3||keys.some(k=>typeof k!=="string"||! /^(activity|plan):[a-f0-9-]{36}$/iu.test(k)))throw new Error("一度に1〜3件の候補を指定してください");
 const session=await resumeStore(),{db,userId}=session,rows=await listResume();
 const [candidates,catalog,works]=await Promise.all([resumeCandidates(rows,tokyoDay()),journalCatalog(),db.from("shiki_works").select("title")]);
 if(works.error)throw new Error("作品を確認できません");
 const shiki=new Set(works.data.map(w=>nameKey(w.title))),results:ImportItem[]=[],created=new Set<string>();
 for(const key of [...new Set(keys)]){
  const c=candidates.find(c=>c.source+":"+c.sourceId===key);
  if(!c){const represented=rows.some(r=>r.source_activity_id===key.split(":")[1]||r.source_plan_id===key.split(":")[1]||r.source_refs?.some(s=>s.source_kind===key.split(":")[0]&&s.source_id===key.split(":")[1]));
   results.push({source:key,status:represented?"skipped":"failed",message:represented?"登録済みです":"候補を再読み込みしてください"});continue;}
  const work=exactCatalog(catalog.entries,"work",c.title);
  const result=await db.rpc("save_theater_catalog_visit",{p_user_id:userId,p_doc:{id:crypto.randomUUID(),watched_on:c.date,start_time:c.time,performance_slot:null,
   work_title:c.title,theater:c.venue||null,event_kind:c.kind==="concert"?"concert":"musical",category:shiki.has(nameKey(work?.name||c.title))?"劇団四季":"その他",attendance_status:c.suggestedStatus,
   source_activity_id:c.source==="activity"?c.sourceId:null,source_plan_id:c.sourcePlanId,allow_new_work:true,allow_new_theater:true}});
  if(result.error){results.push({source:key,status:"failed",message:result.error.code==="23505"?"同日の候補があります。開演時刻と既存記録を確認してください":"登録できませんでした。再試行できます"});continue;}
  results.push({source:key,status:result.data.disposition==="skipped"?"skipped":"success",id:result.data.id});
  if(result.data.disposition!=="skipped")created.add(result.data.id);
 }
 if(created.size){for(const row of (await listResume()).filter(r=>created.has(r.id))){try{await enrichResumeCast(row,session)}catch{const item=results.find(r=>r.id===row.id);if(item)item.message="登録済みです。キャストは詳細から再照合できます"}}}
 return results;
}
