import {test} from "node:test";
import assert from "node:assert/strict";
import {readFile} from "node:fs/promises";
import {setup} from "./resume-db-fixture.mjs";
const a="00000000-0000-4000-8000-000000000001",b="00000000-0000-4000-8000-000000000002",aid="00000000-0000-4000-8000-000000000003",pid="00000000-0000-4000-8000-000000000004";
async function catalogDb(oldDefaults){
 const db=await setup(oldDefaults);
 await db.exec(`alter table activity_records add column title text default 'アナ雪',add column venue text default 'JR東日本四季劇場［春］',add column date date default '2026-12-17',add column time time default '13:30';
 alter table personal_plans add column title text default 'アナと雪の女王',add column venue text default 'JR東日本四季劇場［春］',add column date date default '2026-12-17',add column time time default '13:30';
 create table shiki_works(id uuid primary key default gen_random_uuid(),title text);
 create table works(id uuid primary key default gen_random_uuid(),title text);
 create table shiki_theaters(id uuid primary key default gen_random_uuid(),name text,region text);
 create table theaters(id uuid primary key default gen_random_uuid(),name text,region text);
 create table cast_performances(work_id uuid,theater_id uuid);
 create table archive_works(id bigint primary key,name text);
 create table archive_venues(id bigint primary key,name text,venue_type text);
 create table archive_runs(work_id bigint,venue_id bigint);
 insert into shiki_works(title) values('アナと雪の女王');
 insert into works(title) values('アナと雪の女王');
 insert into shiki_theaters(name,region) values('JR東日本四季劇場［春］','東京');
 insert into cast_performances select w.id,t.id from shiki_works w cross join shiki_theaters t;`);
 if(oldDefaults)await db.exec("alter default privileges in schema public grant all on tables to anon,authenticated,service_role");
 await db.exec(await readFile(new URL("../docs/theater-catalog.sql",import.meta.url),"utf8"));
 return db;
}
const doc=(extra={})=>({watched_on:"2026-12-17",start_time:"13:30",performance_slot:"matinee",work_title:"アナと雪の女王",theater:"JR東日本四季劇場［春］",category:"劇団四季",event_kind:"musical",attendance_status:"attended",...extra});
async function save(db,owner,record){return (await db.query("select save_theater_catalog_visit($1,$2) result",[owner,JSON.stringify(record)])).rows[0].result}
for(const old of [false,true])test("canonical IDs deduplicate all routes, retain provenance and merge only new attendee "+old,async()=>{
 const db=await catalogDb(old);
 try{
 await db.exec("set role service_role");
 const self={kind:"self",status:"attended",paid_amount:10000,seat_floor:"1",seat_row:"3",seat_number:"14"};
 const first=await save(db,a,doc({work_title:"アナ雪",attendees:[self],casts:[{actor_name:"本人確認",role_name:"役"}]}));
 assert.equal(first.disposition,"created");
 const repeated=await save(db,a,doc({attendees:[{...self,paid_amount:9999}]}));assert.equal(repeated.id,first.id);assert.equal(repeated.disposition,"skipped");
 const imported=await save(db,a,doc({source_activity_id:aid,source_plan_id:pid}));assert.equal(imported.id,first.id);assert.equal(imported.disposition,"skipped");
 const again=await save(db,a,doc({source_activity_id:aid}));assert.equal(again.id,first.id);assert.equal(again.disposition,"skipped");
 assert.equal((await db.query("select count(*)::int n from theater_log_sources")).rows[0].n,2);
 const shared=await save(db,a,doc({attendees:[self,{kind:"partner",status:"attended",seat_number:"15"}]}));assert.equal(shared.id,first.id);assert.equal(shared.disposition,"merged");
 assert.equal((await db.query("select count(*)::int n from theater_log_attendees where active")).rows[0].n,2);
 assert.equal((await db.query("select paid_amount from theater_log_attendees a join theater_journal_people p on p.id=a.person_id where p.kind='self'")).rows[0].paid_amount,10000);
 assert.equal((await db.query("select actor_name from theater_log_casts")).rows[0].actor_name,"本人確認");
 const kept=(await db.query("select original_work_title,catalog_work_id from theater_logs where id=$1",[first.id])).rows[0];assert.equal(kept.original_work_title,"アナ雪");assert.ok(kept.catalog_work_id);
 const night=await save(db,a,doc({start_time:"18:00",performance_slot:"soiree",attendees:[self]}));assert.notEqual(night.id,first.id);
 await assert.rejects(save(db,a,doc({start_time:null,performance_slot:null})),/Ambiguous|Uncertain/);
 await assert.rejects(save(db,b,doc({id:first.id,attendees:[self]})),/Record not owned/);
 await assert.rejects(save(db,b,doc({source_activity_id:aid})),/Source not owned/);
 assert.equal((await db.query("select count(*)::int n from theater_logs")).rows[0].n,2);
 }finally{await db.close()}
});
test("custom catalog names require explicit creation and are never exposed to other owners or anonymous users",async()=>{
 const db=await catalogDb(false);
 try{
 await db.exec("set role service_role");
 await assert.rejects(db.query("select resolve_theater_catalog($1,'work','非公開の新作',null,false)",[a]),/explicitly/);
 await db.query("select resolve_theater_catalog($1,'work','非公開の新作',null,true)",[a]);
 await db.exec("reset role;set role anon");
 assert.equal((await db.query("select * from theater_catalog_entries where name='非公開の新作'")).rows.length,0);
 await assert.rejects(db.query("insert into theater_catalog_entries(kind,name,normal_key) values('work','偽造','偽造')"),/permission denied/);
 await assert.rejects(db.query("select save_theater_catalog_visit($1,'{}')",[a]),/permission denied/);
 await db.exec("reset role");await db.query("select set_config('request.jwt.claim.sub',$1,false)",[b]);await db.exec("set role authenticated");
 assert.equal((await db.query("select * from theater_catalog_entries where name='非公開の新作'")).rows.length,0);
 assert.equal((await db.query("select * from theater_plan_tickets where owner_id=$1",[a])).rows.length,0);
 await db.exec("reset role");await db.query("select set_config('request.jwt.claim.sub',$1,false)",[a]);await db.exec("set role authenticated");
 assert.equal((await db.query("select * from theater_catalog_entries where name='非公開の新作'")).rows.length,1);
 await assert.rejects(db.query("update theater_catalog_entries set name='改変'"),/permission denied/);
 }finally{await db.close()}
});

test("plan seats preserve source fields, snapshot performance and enforce owner access",async()=>{
 const db=await catalogDb(false);
 try{
 await db.exec("set role service_role");
 const seats=[{kind:"self",seat_floor:"1",seat_row:"3",seat_number:"14"},{kind:"partner",seat_floor:"1",seat_row:"3",seat_number:"15"}];
 await db.query("select save_theater_plan_tickets($1,$2,$3,$4)",[a,pid,"spring-frozen-40230084",JSON.stringify(seats)]);
 const saved=(await db.query("select * from theater_plan_tickets order by kind")).rows;assert.equal(saved.length,2);assert.equal(String(saved[0].start_time).slice(0,5),"13:30");
 const original=(await db.query("select title,venue,date,time from personal_plans where id=$1",[pid])).rows[0];assert.equal(original.title,"アナと雪の女王");assert.equal(original.venue,"JR東日本四季劇場［春］");
 await assert.rejects(db.query("select save_theater_plan_tickets($1,$2,$3,$4)",[b,pid,"spring-frozen-40230084",JSON.stringify(seats)]),/Plan not owned/);
 await db.exec("reset role");await db.query("select set_config('request.jwt.claim.sub',$1,false)",[b]);await db.exec("set role authenticated");
 assert.equal((await db.query("select * from theater_plan_tickets")).rows.length,0);
 await assert.rejects(db.query("select save_theater_plan_tickets($1,$2,$3,$4)",[a,pid,"fake",JSON.stringify(seats)]),/permission denied/);
 await db.exec("reset role");await db.query("delete from personal_plans where id=$1",[pid]);assert.equal((await db.query("select * from theater_plan_tickets")).rows.length,0);
 }finally{await db.close()}
});
test("known work source annotations are private aliases and do not merge different physical venues",async()=>{
 const db=await catalogDb(false);
 try{
 await db.exec("set role service_role");
 const canonical=(await db.query("select resolve_theater_catalog($1,'work','アナと雪の女王') id",[a])).rows[0].id;
 const variant=(await db.query("select resolve_theater_catalog($1,'work','劇団四季「アナと雪の女王」東京') id",[a])).rows[0].id;assert.equal(variant,canonical);
 const old=(await db.query("select resolve_theater_catalog($1,'theater','名古屋四季劇場',null,true) id",[a])).rows[0].id;
 const modern=(await db.query("select resolve_theater_catalog($1,'theater','MTG名古屋四季劇場［熱田］',null,true) id",[a])).rows[0].id;assert.notEqual(old,modern);
 await db.exec("reset role;set role anon");assert.equal((await db.query("select * from theater_catalog_aliases where alias='劇団四季「アナと雪の女王」東京'")).rows.length,0);
 }finally{await db.close()}
});
