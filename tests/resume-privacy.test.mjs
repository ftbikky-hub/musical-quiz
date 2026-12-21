import {test} from "node:test";
import assert from "node:assert/strict";
import {readFile} from "node:fs/promises";
import {setup} from "./resume-db-fixture.mjs";
const a="00000000-0000-4000-8000-000000000001",b="00000000-0000-4000-8000-000000000002";
const aid="00000000-0000-4000-8000-000000000003",pid="00000000-0000-4000-8000-000000000004";
const doc=(extra={})=>({watched_on:"2026-12-17",start_time:"13:30",performance_slot:"matinee",work_title:"試験作品",theater:"試験劇場",category:"劇団四季",event_kind:"musical",attendance_status:"planned",...extra});
async function save(db,user,record){
 return (await db.query("select save_theater_resume($1,$2) id",[user,JSON.stringify(record)])).rows[0].id;
}
for(const oldDefaults of [false,true])test("private journal enforces per-owner reads and RPC isolation "+oldDefaults,async()=>{
 const db=await setup(oldDefaults);
 try{
  await db.exec("set role service_role");
  const first=await save(db,a,doc({source_activity_id:aid}));
  const again=await save(db,a,doc({source_activity_id:aid}));
  assert.equal(first,again);
  await assert.rejects(save(db,b,doc({source_activity_id:aid})),/Source not owned/);
  await assert.rejects(save(db,b,doc({id:first})),/Record not owned/);
  await save(db,b,doc({work_title:"別利用者の作品"}));
  await db.exec("reset role;set role anon");
  await assert.rejects(db.query("select * from theater_logs"),/permission denied/);
  await assert.rejects(db.query("select save_theater_resume($1,$2)",[a,JSON.stringify(doc())]),/permission denied/);
  await db.exec("reset role");
  await db.query("select set_config('request.jwt.claim.sub',$1,false)",[a]);
  await db.exec("set role authenticated");
  const own=(await db.query("select id from theater_logs")).rows;
  assert.equal(own.length,1);assert.equal(own[0].id,first);
  await assert.rejects(db.query("select fill_resume_casts($1,$2,'{}','[]')",[a,first]),/permission denied/);
  await db.exec("reset role");
  assert.equal((await db.query("select public from storage.buckets where id='theater-photos'")).rows[0].public,false);
 }finally{await db.close()}
});
test("transactional duplicate checks separate matinee/soiree and reject uncertain repeat",async()=>{
 const db=await setup();
 try{
  await db.exec("set role service_role");
  const first=await save(db,a,doc());
  const second=await save(db,a,doc({start_time:"18:00",performance_slot:"soiree"}));assert.notEqual(first,second);
  await assert.rejects(save(db,a,doc({start_time:null,performance_slot:null})),/Possible duplicate/);
  assert.equal((await db.query("select count(*)::int n from theater_logs")).rows[0].n,2);
 }finally{await db.close()}
});
test("manual confirmed casts survive automatic correction and scheduled casts never become attendance",async()=>{
 const db=await setup();
 try{
  await db.exec("set role service_role");
  const record=doc({attendance_status:"attended",casts:[{role_name:"アナ",actor_name:"本人確認",sort_order:0}]});
  const id=await save(db,a,record);
  const context={...(await db.query("select * from theater_logs where id=$1",[id])).rows[0],watched_on:record.watched_on};
  await db.query("select fill_resume_casts($1,$2,$3,$4)",[a,id,JSON.stringify(context),JSON.stringify([{role_name:"アナ",actors:["公式候補"],source_kind:"actual",confirmation:"confirmed",source_ref:"official",sort_order:0}])]);
  assert.equal((await db.query("select actor_name from theater_log_casts where log_id=$1",[id])).rows[0].actor_name,"本人確認");
  await assert.rejects(db.query("select fill_resume_casts($1,$2,$3,$4)",[a,id,JSON.stringify(context),JSON.stringify([{role_name:"別役",actors:["予定"],source_kind:"weekly",confirmation:"confirmed"}])]),/Scheduled cast/);
  await db.query("update theater_logs set impression='保持する',rating=5 where id=$1",[id]);
  await save(db,a,doc({id,paid_amount:12500}));
  const kept=(await db.query("select impression,rating from theater_logs where id=$1",[id])).rows[0];
  assert.equal(kept.impression,"保持する");assert.equal(kept.rating,5);
  assert.equal((await db.query("select count(*)::int n from theater_log_casts where log_id=$1",[id])).rows[0].n,1);
 }finally{await db.close()}
});

test("forged name selection never overrides the verified Auth identity",async()=>{
 const ts=await import("typescript"),vm=await import("node:vm");
 const code=ts.transpileModule(await readFile(new URL("../lib/journal-members.ts",import.meta.url),"utf8"),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2020}}).outputText;
 for(const valid of [false,true]){
  let lookedUp=null;const module={exports:{}};
  const chain={select(){return chain},eq(_,id){lookedUp=id;return chain},maybeSingle:async()=>({data:{id:a,display_name:"本人",avatar_url:null}})};
  vm.runInNewContext(code,{module,exports:module.exports,process:{env:{}},require(name){
   const mocks={
    "next/headers":{cookies:async()=>({get:key=>key==="theatre-shared-session"?{value:"verified-token"}:{value:b}})},
    "next/navigation":{redirect:()=>{throw Error("redirect")}},
    "@/lib/weekly-cast/owner":{authClient:()=>({auth:{getUser:async()=>valid?{data:{user:{id:a}},error:null}:{data:{user:null},error:{message:"bad token"}}}})},
    "@/lib/shared-auth-cookie":{SHARED_SESSION_COOKIE:"theatre-shared-session"},
    "@/lib/supabase/client":{supabase:{from:()=>chain}},
    "@/lib/supabase/admin":{supabaseAdmin:{rpc:async()=>({data:a,error:null})}},
    "./member-names":{JOURNAL_MEMBER_COOKIE:"theatre-journal-member",isMemberId:()=>true,journalRedirectTarget:x=>x},
   };
   if(name in mocks)return mocks[name];throw Error(name);
  }});
  const user=await module.exports.getCurrentJournalMember();
  assert.equal(user?.id??null,valid?a:null);assert.equal(lookedUp,valid?a:null);
 }
});

test("photo captions keep existing IDs and a performance change requires manual cast reconfirmation",async()=>{
 const db=await setup();
 try{
  await db.exec("set role service_role");
  const id="00000000-0000-4000-8000-000000000099",path=a+"/"+id+"/photo.jpg";
  await save(db,a,doc({id,casts:[{role_name:"役",actor_name:"本人確認"}],photos:[{storage_path:path,caption:"前"}]}));
  const before=(await db.query("select id from theater_log_photos where log_id=$1",[id])).rows[0].id;
  await save(db,a,doc({id,photos:[{storage_path:path,caption:"後"}]}));
  const after=(await db.query("select id,caption from theater_log_photos where log_id=$1",[id])).rows[0];
  assert.equal(after.id,before);assert.equal(after.caption,"後");
  await assert.rejects(save(db,a,doc({id,start_time:"14:00"})),/Confirm cast/);
  assert.equal((await db.query("select start_time from theater_logs where id=$1",[id])).rows[0].start_time,"13:30:00");
 }finally{await db.close()}
});

test("verified identity binding preserves legacy IDs and refuses unrelated users",async()=>{
 const db=await setup();
 try{
  await db.query("insert into theatre_private.journal_bindings(auth_user_id,journal_user_id) values($1,$2)",[a,b]);
  await db.exec("set role service_role");const id=await save(db,b,doc());await db.exec("reset role");
  await db.query("select set_config('request.jwt.claim.sub',$1,false)",[a]);await db.exec("set role authenticated");
  assert.equal((await db.query("select id from theater_logs")).rows[0].id,id);
  await assert.rejects(db.query("select * from theatre_private.journal_bindings"),/permission denied/);
  await assert.rejects(db.query("select journal_member_for_auth($1)",[b]),/permission denied/);
  await db.exec("reset role");await db.query("select set_config('request.jwt.claim.sub',$1,false)",["00000000-0000-4000-8000-000000000088"]);await db.exec("set role authenticated");
  assert.equal((await db.query("select id from theater_logs")).rows.length,0);
 }finally{await db.close()}
});

test("official seating layout selection is stored without changing owner or source links",async()=>{
 const db=await setup();
 try{
  const id=(await db.query("select public.save_theater_resume($1,$2::jsonb) id",[a,JSON.stringify({watched_on:"2026-12-17",work_title:"アナと雪の女王",theater:"JR東日本四季劇場［春］",performance_slot:"matinee",attendance_status:"attended",seat_layout_id:"spring-frozen-40230084",seat_floor:"1",seat_row:"3",seat_number:"14"})])).rows[0].id;
  assert.equal((await db.query("select seat_layout_id from theater_logs where id=$1",[id])).rows[0].seat_layout_id,"spring-frozen-40230084");
  await db.query("select public.save_theater_resume($1,$2::jsonb)",[a,JSON.stringify({id,watched_on:"2026-12-17",work_title:"アナと雪の女王",theater:"JR東日本四季劇場［春］",performance_slot:"matinee",attendance_status:"attended"})]);
  assert.equal((await db.query("select seat_layout_id from theater_logs where id=$1",[id])).rows[0].seat_layout_id,"spring-frozen-40230084","old call sites preserve the reviewed layout");
 }finally{await db.close()}
});

test("one shared performance has independent owned tickets, no duplicate casts or source records",async()=>{
 const db=await setup();
 try{
 await db.exec("set role service_role");
 const id="00000000-0000-4000-8000-000000000055";
 const visit=doc({id,attendees:[{kind:"self",status:"attended",paid_amount:12000,seat_row:"A",seat_number:"1"},{kind:"partner",status:"planned",paid_amount:null,seat_row:"A",seat_number:"2"}],casts:[{actor_name:"本人確認",role_name:"役"}]});
 await db.query("select save_theater_visit($1,$2)",[a,JSON.stringify(visit)]);
 assert.equal((await db.query("select count(*)::int n from theater_logs")).rows[0].n,1);
 assert.equal((await db.query("select count(*)::int n from theater_log_casts")).rows[0].n,1);
 let tickets=(await db.query("select status,paid_amount from theater_log_attendees order by paid_amount nulls last")).rows;
 assert.deepEqual(tickets,[{status:"attended",paid_amount:12000},{status:"planned",paid_amount:null}]);
 await assert.rejects(db.query("select save_theater_visit($1,$2)",[b,JSON.stringify(visit)]),/Record not owned/);
 await assert.rejects(db.query("select save_theater_visit($1,$2)",[a,JSON.stringify({...visit,attendees:[visit.attendees[0],visit.attendees[0]]})]),/Duplicate attendee/);
 await db.query("select save_theater_visit($1,$2)",[a,JSON.stringify({...visit,casts:undefined,attendees:[{kind:"partner",status:"attended",paid_amount:0,seat_row:"B",seat_number:"3"}]})]);
 tickets=(await db.query("select active,paid_amount from theater_log_attendees order by paid_amount")).rows;
 assert.deepEqual(tickets,[{active:true,paid_amount:0},{active:false,paid_amount:12000}],"deselected tickets retained without being counted");
 await db.query("select rename_journal_partner($1,$2)",[a,"思い出の相棒"]);
 assert.equal((await db.query("select display_name from theater_journal_people where owner_id=$1 and kind='partner'",[a])).rows[0].display_name,"思い出の相棒");
 await db.exec("reset role;set role anon");
 await assert.rejects(db.query("select * from theater_log_attendees"),/permission denied/);
 await db.exec("reset role");await db.query("select set_config('request.jwt.claim.sub',$1,false)",[b]);await db.exec("set role authenticated");
 assert.equal((await db.query("select * from theater_log_attendees")).rows.length,0);
 assert.equal((await db.query("select * from theater_journal_people")).rows.length,0);
 await assert.rejects(db.query("select save_theater_visit($1,$2)",[a,JSON.stringify(visit)]),/permission denied/);
 }finally{await db.close()}
});
test("planned manual cast is not an appearance and actual data can replace it",async()=>{
 const db=await setup();
 try{
 await db.exec("set role service_role");
 const id="00000000-0000-4000-8000-000000000066",visit=doc({id,casts:[{actor_name:"予定者",role_name:"役"}],attendees:[{kind:"self",status:"planned"}]});
 await db.query("select save_theater_visit($1,$2)",[a,JSON.stringify(visit)]);
 assert.equal((await db.query("select confirmation from theater_log_casts")).rows[0].confirmation,"planned");
 await db.query("select save_theater_visit($1,$2)",[a,JSON.stringify({...visit,casts:undefined,attendees:[{kind:"self",status:"attended"}]})]);
 const context={...(await db.query("select * from theater_logs where id=$1",[id])).rows[0],watched_on:visit.watched_on};
 await db.query("select fill_resume_casts($1,$2,$3,$4)",[a,id,JSON.stringify(context),JSON.stringify([{role_name:"役",actors:["実際の出演者"],source_kind:"actual",confirmation:"confirmed"}])]);
 assert.equal((await db.query("select actor_name from theater_log_casts")).rows[0].actor_name,"実際の出演者");
 }finally{await db.close()}
});
test("owner-confirmed occasion persists only on its shared visit",async()=>{
 const db=await setup();try{await db.exec("set role service_role");
 const id="00000000-0000-4000-8000-000000000077";await db.query("select save_theater_visit($1,$2)",[a,JSON.stringify(doc({id,occasion:"opening"}))]);
 assert.equal((await db.query("select occasion from theater_logs where id=$1",[id])).rows[0].occasion,"opening");
 await db.query("select save_theater_visit($1,$2)",[a,JSON.stringify(doc({id}))]);
 assert.equal((await db.query("select occasion from theater_logs where id=$1",[id])).rows[0].occasion,"opening","older writers preserve explicit labels");
 }finally{await db.close()}
});