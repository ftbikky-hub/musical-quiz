import {test} from "node:test";
import assert from "node:assert/strict";
import {readFile} from "node:fs/promises";
import ts from "typescript";
import * as model from "../lib/theater-resume/model.ts";
async function compiled(path,dependencies){
 const text=await readFile(new URL("../"+path,import.meta.url),"utf8");
 const js=ts.transpileModule(text,{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2020}}).outputText;
 const module={exports:{}};new Function("require","module","exports",js)(name=>{if(!(name in dependencies))throw new Error("Unexpected dependency "+name);return dependencies[name]},module,module.exports);return module.exports;
}
test("bulk import enriches older owned Shiki records and keeps successful records when cast lookup fails",async()=>{
 for(const fail of [false,true]){
  const rows=[],enriched=[],session={db:{from:()=>({select:async()=>({data:[{title:"アナと雪の女王"}],error:null})}),rpc:async(name,{p_user_id,p_doc})=>{assert.equal(p_user_id,"verified-owner");rows.push({...p_doc,casts:[],photos:[]});return {data:p_doc.id,error:null}}},userId:"verified-owner"};
  const store={resumeStore:async()=>session,listResume:async()=>rows,resumeCandidates:async()=>[{source:"activity",sourceId:"source-1",sourcePlanId:null,date:"2024-01-10",time:"13:30",title:"アナと雪の女王",venue:"JR東日本四季劇場［春］",kind:"theatre",suggestedStatus:"attended"}],enrichResumeCast:async(row,s)=>{assert.equal(s,session);enriched.push(row);if(fail)throw new Error("DB unavailable")}};
  const actions=await compiled("app/theater-log/resume-actions.ts",{"next/navigation":{redirect:path=>{throw new Error("REDIRECT "+path)}},"next/cache":{revalidatePath:()=>{}},"@/lib/theater-resume/store":store,"@/lib/theater-resume/model":model,"@/lib/weekly-cast/model":{tokyoDay:()=>"2026-12-20"},"@/lib/theater-seats/layouts":{seatLayouts:[]},"@/lib/theater-seats/model":{}});
  const form=new FormData();form.append("source","activity:source-1");
  await assert.rejects(actions.importResume(form),new RegExp("REDIRECT /theater-log"+(fail?"\\?castUpdate=pending":"$")));
  assert.equal(rows.length,1);assert.equal(rows[0].source_activity_id,"source-1");assert.equal(enriched.length,1);assert.equal(enriched[0].watched_on,"2024-01-10");
 }
});
test("historical enrichment requires exact work, theatre, date and session; a verified context can be reused",async()=>{
 const base={id:"log",watched_on:"2024-01-10",work_title:"アナと雪の女王",theater:"JR東日本四季劇場［春］",category:"劇団四季",attendance_status:"attended",performance_slot:"matinee",casts:[],photos:[]};
 for(const slot of ["matinee","soiree",null]){
  const fills=[],filters=[],data={wc_current:[],shiki_works:[{id:"w",title:base.work_title}],shiki_theaters:[{id:"t",name:base.theater}],cast_performances:[{id:1,work_id:"w",theater_id:"t",performance_date:base.watched_on,session:"マチネ"}],cast_appearances:[{performance_id:1,role:{role_name:"アナ"},performer:{name:"確認俳優"}}]};
  const db={from:table=>{const conditions=[];const q={select:()=>q,eq:(k,v)=>{conditions.push([k,v]);filters.push([table,k,v]);return q},lte:()=>q,gte:()=>q,then:(yes,no)=>Promise.resolve({data:data[table].filter(r=>conditions.every(([k,v])=>r[k]===v)),error:null}).then(yes,no)};return q},rpc:async(name,doc)=>{fills.push(doc);return {data:1,error:null}}};
  const store=await compiled("lib/theater-resume/store.ts",{"server-only":{},"@/lib/supabase/admin":{supabaseAdmin:db},"@/lib/journal-members":{getCurrentJournalMember:async()=>{throw new Error("must reuse verified context")}},"./model":model});
  await store.enrichResumeCast({...base,performance_slot:slot},{db,userId:"verified-owner",member:{id:"verified-owner"}});
  if(slot==="matinee"){assert.equal(fills.length,1);assert.equal(fills[0].p_rows[0].source_kind,"history");assert.equal(fills[0].p_rows[0].confirmation,"confirmed");assert.equal(fills[0].p_rows[0].actors[0],"確認俳優");}
  else assert.equal(fills.length,0);
 }
});

test("actual cast location annotations match only verified theatre identities",async()=>{
 const row={id:"log",watched_on:"2026-12-19",work_title:"アナと雪の女王",theater:"JR東日本四季劇場［春］",category:"劇団四季",attendance_status:"attended",performance_slot:"matinee",casts:[],photos:[]};
 const sheet={kind:"actual",starts:row.watched_on,ends:row.watched_on,work:row.work_title,theater:"ＪＲ東日本四季劇場［春］（浜松町・竹芝）",url:"https://www.shiki.jp/cast/",entries:[{category:"主要キャスト",role:"アナ",actor:"確認俳優",slots:[],raw:""}]};
 assert.equal(model.castForPerformance(sheet,row)[0].confirmation,"confirmed");
 assert.deepEqual(model.castForPerformance({...sheet,theater:"JR東日本四季劇場［秋］（浜松町・竹芝）"},row),[]);
 assert.deepEqual(model.castForPerformance({...sheet,theater:"JR東日本四季劇場［春］（別棟）"},row),[]);
 assert.notEqual(model.venueKey("名古屋四季劇場"),model.venueKey("MTG名古屋四季劇場［熱田］"));
});
