import {test} from "node:test";
import assert from "node:assert/strict";
import {readFile} from "node:fs/promises";
import {PGlite} from "@electric-sql/pglite";
import {castCronHeader,castCronAuthorized} from "../lib/weekly-cast/cron-auth.ts";
test("scheduler signatures reject forgery, stale/future requests, replay outside window and short keys",()=>{
 const key="k".repeat(72),now=new Date("2026-12-17T03:05:00Z");
 const header=castCronHeader(key,now);
 assert.equal(castCronAuthorized(header,key,now),true);
 assert.equal(castCronAuthorized(header,key,new Date(now.getTime()+300000)),true);
 assert.equal(castCronAuthorized(header,key,new Date(now.getTime()+301000)),false);
 assert.equal(castCronAuthorized(header,key,new Date(now.getTime()-301000)),false);
 assert.equal(castCronAuthorized(header,"x".repeat(72),now),false);
 assert.equal(castCronAuthorized(header,"short",now),false);
 assert.equal(castCronAuthorized(header+"x",key,now),false);
 assert.equal(castCronAuthorized(header,key,now,"both"),false);
 assert.equal(castCronAuthorized(castCronHeader(key,now,"both"),key,now,"both"),true);
 assert.equal(castCronAuthorized(null,key,now),false);
 assert.equal(castCronAuthorized(header.replace(/\d/,"x"),key,now),false);
});
for(const oldDefaults of [false,true])test("cron installation starts inactive, secret ACLs are minimal, disabled acquisition never dispatches "+oldDefaults,async()=>{
 const db=new PGlite();
 try{
 await db.exec("create role anon;create role authenticated;create role service_role bypassrls;grant usage on schema public to anon,authenticated,service_role");
 if(oldDefaults)await db.exec("alter default privileges in schema public grant all on tables to anon,authenticated,service_role");
 // Fixtures for extensions unavailable in WASM. They model call boundaries only,
 // not pg_cron's timing, network delivery, or production HMAC correctness.
 await db.exec("create schema cron;create schema net;create schema extensions;"+
 "create table cron.job(jobid bigint generated always as identity,jobname text,schedule text,command text,active boolean default true);"+
 "create table net.calls(url text,body jsonb,headers jsonb,timeout_milliseconds integer);"+
 "create function cron.schedule(job_name text,expression text,sql_command text) returns bigint language plpgsql as $$declare id bigint;begin insert into cron.job(jobname,schedule,command)values(job_name,expression,sql_command)returning jobid into id;return id;end$$;"+
 "create function cron.alter_job(job_id bigint,active boolean default null)returns void language plpgsql as $$begin update cron.job set active=$2 where jobid=$1;end$$;"+
 "create function net.http_post(url text,body jsonb,headers jsonb,timeout_milliseconds integer)returns bigint language plpgsql as $$begin insert into net.calls values(url,body,headers,timeout_milliseconds);return 1;end$$;"+
 "create function extensions.hmac(bytea,bytea,text)returns bytea language sql as $$select decode(repeat('ab',32),'hex')$$;");
 await db.exec(await readFile(new URL("../supabase/migrations/20261210025337_weekly_cast.sql",import.meta.url),"utf8"));
 const originalAcl=JSON.stringify((await db.query("select relacl::text,relrowsecurity from pg_class where oid='wc_settings'::regclass")).rows);
 const sql=await readFile(new URL("../supabase/migrations/20261217021459_weekly_cast_scheduler.sql",import.meta.url),"utf8");
 assert.doesNotMatch(sql,/update\\s+cron\\.job/i);
 await db.exec(sql.replace(/^create extension if not exists (?:pg_cron|pg_net);$/gm,""));
 assert.equal(JSON.stringify((await db.query("select relacl::text,relrowsecurity from pg_class where oid='wc_settings'::regclass")).rows),originalAcl);
 const job=(await db.query("select * from cron.job")).rows[0];
 assert.equal(job.schedule,"5,35 * * * *");
 assert.equal(job.active,false);
 assert.equal(job.command,"select public.wc_dispatch_acquisition()");
 for(const role of ["anon","authenticated","service_role"]){
  await db.exec("set role "+role);
  await assert.rejects(db.query("select wc_dispatch_acquisition()"),/permission denied/);
  if(role==="service_role"){
   assert.equal((await db.query("select length(secret) as n from wc_scheduler_config")).rows[0].n,72);
   await assert.rejects(db.exec("update wc_scheduler_config set secret=repeat('x',72)"),/permission denied/);
  }else await assert.rejects(db.query("select secret from wc_scheduler_config"),/permission denied/);
  await db.exec("reset role");
 }
 assert.equal((await db.query("select relrowsecurity from pg_class where oid='wc_scheduler_config'::regclass")).rows[0].relrowsecurity,true);
 await db.exec("update wc_settings set enabled=false");
 assert.equal((await db.query("select wc_dispatch_acquisition() as id")).rows[0].id,null);
 assert.equal((await db.query("select count(*)::int as n from net.calls")).rows[0].n,0);
 await db.exec("update wc_settings set enabled=true");
 assert.equal((await db.query("select wc_dispatch_acquisition() as id")).rows[0].id,1);
 const call=(await db.query("select url,body,headers,timeout_milliseconds from net.calls")).rows[0];
 assert.equal(call.url,"https://musical-quiz-delta.vercel.app/cast/weekly/scheduled");
 assert.match(call.headers.Authorization,/^CastCron \d{10}:[a-f0-9]{64}$/);
 assert.equal(call.timeout_milliseconds,65000);
 assert.equal(call.headers["Content-Type"],"application/json");
 assert.equal(call.headers["X-Cast-Scope"],"auto");
 await assert.rejects(db.query("select wc_dispatch_acquisition('forged')"),/Invalid cast scope/);
 }finally{await db.close()}
});

test("official/save verification is order independent but keeps pending dates and raw text exact",async()=>{
 const {castEntriesEqual,verifySavedCast}=await import("../lib/weekly-cast/verify.ts");
 const rows=[{category:"主要",role:"主人公",actor:"甲",raw:"（17日）",slots:[{date:"2026-12-17",session:null}]},
 {category:"主要",role:"主人公",actor:"",raw:"未定（18日〜20日）",slots:[{date:"2026-12-18",session:null}]}];
 assert.equal(castEntriesEqual(rows,[...rows].reverse()),true);
 assert.equal(castEntriesEqual(rows,[rows[0],{...rows[1],actor:"推測した俳優"}]),false);
 assert.equal(castEntriesEqual(rows,[rows[0],{...rows[1],raw:"未定"}]),false);
 const sheet={kind:"weekly",starts:"2026-12-14",ends:"2026-12-20",url:"https://www.shiki.jp/cast/weekly/1234_5678",
  work:"見本",performance:"見本 東京",city:"東京",theater:"劇場",periodRaw:"今週",updatedRaw:"2026/12/17",entries:rows};
 let saved={ends:sheet.ends,url:sheet.url,theater:sheet.theater,period_raw:sheet.periodRaw,updated_raw:sheet.updatedRaw,entries:[...rows].reverse()};
 const q={select:()=>q,eq:()=>q,single:async()=>({data:saved,error:null})},db={from:()=>q};
 await verifySavedCast(db,sheet);
 saved={...saved,entries:[rows[0]]};
 await assert.rejects(verifySavedCast(db,sheet),/保存内容が一致/);
});
