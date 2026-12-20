import {test} from "node:test";
import assert from "node:assert/strict";
import {readFile} from "node:fs/promises";
import vm from "node:vm";
import {PGlite} from "@electric-sql/pglite";
import {WebPushError} from "web-push";
import {sendCastPush,flushCastPush,makePushReceipt,validPushReceipt,pushFailure} from "../lib/weekly-cast/push.ts";
const alertId="792a4f82-5065-4859-a131-fab67c412bc4";
const subscriptionId="111dafba-77e1-4de7-9f16-6cdffb161605";
const config={public_key:"test-public",private_key:"test-private"};
test("push TTL is 24h, topics stable, and signed receipts are bound to one delivery",async()=>{
 let sent;
 const receipt=makePushReceipt(alertId,subscriptionId,config.private_key);
 await sendCastPush({endpoint:"https://web.push.apple.com/test",keys:{}},config,{title:"見本",body:"変更",id:alertId,receipt},
  async(sub,body,options)=>{sent={body:JSON.parse(body),options};return {statusCode:201}});
 assert.equal(sent.options.TTL,86400);
 assert.equal(sent.options.topic,alertId.replaceAll("-",""));
 assert.equal(sent.body.receipt.token,receipt.token);
 assert.equal(validPushReceipt(receipt,config.private_key),true);
 assert.equal(validPushReceipt({...receipt,subscriptionId:alertId},config.private_key),false);
 assert.equal(validPushReceipt({...receipt,alertId:subscriptionId},config.private_key),false);
 assert.equal(validPushReceipt({...receipt,token:"bad"},config.private_key),false);
 assert.equal(validPushReceipt(receipt,"wrong-key"),false);
});
test("failure reasons retain gateway status and Retry-After without secrets or raw bodies",()=>{
 const expired=new WebPushError("gone",410,{},'{"reason":"Unregistered"}',"https://web.push.apple.com/secret");
 assert.equal(pushFailure(expired).error_code,"Unregistered");
 const limited=new WebPushError("limit",429,{"retry-after":"3600"},'{"reason":"TooManyRequests"}',"secret");
 assert.equal(pushFailure(limited).retry_after,"3600");
 assert.equal(pushFailure(limited).gateway_status,429);
 const opaque=new WebPushError("secret",403,{},'{"reason":"https://example.org/private-token"}',"secret");
 assert.equal(pushFailure(opaque).error_code,"HTTP_403");
 assert.ok(!JSON.stringify(pushFailure(opaque)).includes("private-token"));
 assert.equal(pushFailure(Object.assign(new Error("private-url"),{code:"ETIMEDOUT"})).error_code,"ETIMEDOUT");
});
test("flush records success and failure per device and soft-disables expired endpoints",async()=>{
 const claims=[{alert_id:alertId,subscription_id:subscriptionId,work:"作品A",kind:"weekly",endpoint:"https://web.push.apple.com/a",keys:{}},
  {alert_id:subscriptionId,subscription_id:alertId,work:"作品B",kind:"weekly",endpoint:"https://web.push.apple.com/b",keys:{}}];
 const writes=[];let sends=0;
 const db={
  rpc:()=>({maybeSingle:async()=>({data:claims.shift()??null})}),
  from:table=>({
   maybeSingle:async()=>({data:config}),
   select:()=>({maybeSingle:async()=>({data:config})}),
   update:value=>{const row={table,value,filters:[]};writes.push(row);const q={eq:(key,val)=>{row.filters.push([key,val]);return q},then:resolve=>Promise.resolve(resolve({error:null}))};return q},
   delete:()=>{throw Error("delivery audit must never be deleted")}
  }),
 };
 await flushCastPush(db,async(sub,c,payload)=>{
  assert.equal(validPushReceipt(payload.receipt,config.private_key),true);
  if(sends++===0)return {statusCode:201};
  throw new WebPushError("gone",410,{},'{"reason":"Unregistered"}',sub.endpoint);
 });
 assert.equal(sends,2);
 assert.ok(writes.some(w=>w.table==="wc_push_subscriptions"&&w.value.disabled_at));
 const results=writes.filter(w=>w.table==="wc_push_deliveries");
 assert.equal(results[0].value.gateway_status,201);
 assert.ok(results[0].value.accepted_at);
 assert.equal(results[1].value.gateway_status,410);
 assert.equal(results[1].value.error_code,"Unregistered");
 assert.equal(results[1].value.outcome,"failed");
 await flushCastPush(db,async()=>{throw Error("claimed delivery must not resend")});
});
test("service worker acknowledges receipt/display separately and keeps a stable dedup tag",async()=>{
 const code=await readFile(new URL("../public/cast-alerts-sw.js",import.meta.url),"utf8");
 const handlers={},acks=[],shown=[];
 const payload={id:alertId,title:"見本",body:"変更",receipt:makePushReceipt(alertId,subscriptionId,config.private_key)};
 let fails=false;
 const context=vm.createContext({self:{addEventListener:(type,handler)=>{handlers[type]=handler},
  registration:{showNotification:async(title,options)=>{if(fails)throw Object.assign(new Error(),{name:"NotAllowedError"});shown.push(options)}}},
  fetch:async(url,options)=>{acks.push(JSON.parse(options.body));return {ok:true}},URL,clients:{},AbortController,setTimeout,clearTimeout});
 vm.runInContext(code,context);
 await new Promise((resolve,reject)=>handlers.push({data:{json:()=>payload},waitUntil:p=>p.then(resolve,reject)}));
 assert.deepEqual(acks.map(a=>a.stage).sort(),["displayed","received"]);
 assert.equal(shown[0].tag,alertId);
 assert.equal(shown[0].renotify,false);
 acks.length=0;fails=true;
 await new Promise((resolve,reject)=>handlers.push({data:{json:()=>payload},waitUntil:p=>p.then(resolve,reject)}));
 assert.deepEqual(acks.map(a=>a.stage).sort(),["failed","received"]);
 assert.equal(acks.find(a=>a.stage==="failed").error,"NotAllowedError");
});
for(const oldDefaults of [false,true])test("audit migration preserves ACLs, scope, claim dedup and disabled history "+oldDefaults,async()=>{
 const db=new PGlite();
 try{
 await db.exec("create role anon;create role authenticated;create role service_role bypassrls;grant usage on schema public to anon,authenticated,service_role");
 if(oldDefaults)await db.exec("alter default privileges in schema public grant all on tables to anon,authenticated,service_role");
 const paths=["20261210025337_weekly_cast","20261210040000_weekly_cast_favorites","20261210110000_weekly_cast_repair","20261210112000_weekly_cast_order_insensitive","20261210140800_weekly_cast_alerts"];
 for(const path of paths)await db.exec(await readFile(new URL("../supabase/migrations/"+path+".sql",import.meta.url),"utf8"));
 const acl=async()=>JSON.stringify((await db.query("select relname,relacl::text,relrowsecurity,reloptions from pg_class where relnamespace='public'::regnamespace and relname in ('wc_push_subscriptions','wc_push_deliveries','wc_run_summary') order by relname")).rows);
 const before=await acl();
 await db.exec(await readFile(new URL("../supabase/migrations/20261217021405_weekly_cast_delivery_audit.sql",import.meta.url),"utf8"));
 assert.equal(await acl(),before);
 for(const role of ["anon","authenticated"]){
  await db.exec("set role "+role);
  for(const sql of ["select received_at from wc_push_deliveries","select alert_scope from wc_run_summary","select * from wc_claim_push()"])
   await assert.rejects(db.query(sql),/permission denied/);
  await db.exec("reset role");
 }
 await db.exec("set role service_role");
 await db.query("select alert_scope from wc_run_summary");
 await db.exec("insert into wc_push_subscriptions(endpoint,keys,audience) values ('test-a','{}','all'),('test-b','{}','all')");
 const scalar=async(sql,args=[])=>Object.values((await db.query(sql,args)).rows[0])[0];
 const save=async(actor)=>{
 const id=await scalar("select wc_begin('import')");
 await db.query("update wc_runs set mode='manual',target_count=1,alert_scope='weekly' where id=$1",[id]);
 await db.query("select wc_record($1,$2)",[id,JSON.stringify({kind:"weekly",starts:"2026-12-14",ends:"2026-12-20",work:"検証",performance:"検証",city:"東京",theater:"",url:"https://www.shiki.jp/cast/weekly/1234_5678",periodRaw:"今週",updatedRaw:"",entries:[{category:"主要キャスト",role:"一",actor,raw:"",slots:[]}]})]);
 await db.query("update wc_runs set finished_at=now() where id=$1",[id]);
 };
 await save("甲");await save("乙");
 assert.equal(await scalar("select count(*)::int from wc_push_deliveries"),2);
 await db.exec("update wc_push_subscriptions set disabled_at=now()");
 assert.equal((await db.query("select * from wc_claim_push()")).rows.length,0);
 await db.exec("update wc_push_subscriptions set disabled_at=null where endpoint='test-a'");
 await db.exec("reset role;update wc_alerts set detected_at=now()-interval '23 hours';set role service_role");
 const claim=(await db.query("select * from wc_claim_push()")).rows[0];
 assert.ok(claim);
 assert.ok(await scalar("select expires_at is not null from wc_push_deliveries where attempted_at is not null"));
 assert.equal((await db.query("select * from wc_claim_push()")).rows.length,0);
 await db.exec("update wc_push_subscriptions set disabled_at=now() where endpoint='test-a'");
 assert.equal(await scalar("select count(*)::int from wc_push_deliveries"),2);
 await save("丙");
 assert.equal(await scalar("select count(*)::int from wc_push_deliveries"),2);
 }finally{await db.close()}
});

test("rate limit records the failure and stops the flush without claiming further deliveries",async()=>{
 let calls=0,sends=0;const writes=[];
 const delivery={alert_id:alertId,subscription_id:subscriptionId,work:"作品",kind:"weekly",endpoint:"https://web.push.apple.com/a",keys:{}};
 const db={rpc:()=>({maybeSingle:async()=>{calls++;return {data:delivery}}}),
  from:table=>({select:()=>({maybeSingle:async()=>({data:config})}),
   update:value=>{writes.push({table,value});const q={eq:()=>q,then:r=>Promise.resolve(r({error:null}))};return q}})};
 await flushCastPush(db,async()=>{sends++;throw new WebPushError("rate",429,{"retry-after":"3600"},'{"reason":"TooManyRequests"}',"secret")});
 assert.equal(calls,1);assert.equal(sends,1);
 assert.equal(writes[0].value.error_code,"TooManyRequests");
 assert.equal(writes[0].value.retry_after,"3600");
});

test("updated worker handshake and diagnostics do not delay notification display", async()=>{
 const code=await readFile(new URL("../public/cast-alerts-sw.js",import.meta.url),"utf8");
 const handlers={},order=[],messages=[];
 let release;
 const blocked=new Promise(resolve=>{release=resolve});
 const context=vm.createContext({
   self:{addEventListener:(type,handler)=>{handlers[type]=handler},
     registration:{showNotification:async()=>{order.push("display")}}},
   clients:{matchAll:async()=>[{postMessage:m=>messages.push(m)}]},
   fetch:async()=>{order.push("ack");await blocked;return {ok:true}},
   AbortController,setTimeout,clearTimeout,URL,
 });
 vm.runInContext(code,context);
 let version;
 handlers.message({data:{type:"CAST_PUSH_VERSION"},ports:[{postMessage:v=>{version=v.version}}]});
 assert.equal(version,"2026-12-20.1");
 const payload={id:alertId,testId:subscriptionId,receipt:makePushReceipt(alertId,subscriptionId,config.private_key)};
 let complete;
 handlers.push({data:{json:()=>payload},waitUntil:p=>{complete=p}});
 await new Promise(resolve=>setTimeout(resolve,0));
 assert.equal(order[0],"display");
 assert.equal(messages[0].stage,"displayed");
 assert.equal(messages[0].testId,subscriptionId);
 release(); await complete;
});
test("application key comparison and unconfirmed detection distinguish gateway acceptance from display",async()=>{
 const {sameKey,deliveryState}=await import("../app/cast/weekly/push-client.ts");
 assert.equal(sameKey(new Uint8Array([1,2]).buffer,new Uint8Array([1,2])),true);
 assert.equal(sameKey(new Uint8Array([1,3]).buffer,new Uint8Array([1,2])),false);
 assert.equal(sameKey(null,new Uint8Array([1,2])),false);
 const now=Date.parse("2026-12-20T01:00:00Z");
 const row={accepted_at:"2026-12-20T00:00:00Z",displayed_at:null,expires_at:"2026-12-21T00:00:00Z",display_error:null};
 assert.equal(deliveryState(row,now),"unconfirmed");
 assert.equal(deliveryState({...row,displayed_at:row.accepted_at},now),"displayed");
 assert.equal(deliveryState({...row,accepted_at:null},now),"not-accepted");
 assert.equal(deliveryState({...row,display_error:"NotAllowedError"},now),"display-failed");
 assert.equal(deliveryState({...row,expires_at:row.accepted_at},now),"expired-unconfirmed");
 assert.equal(deliveryState(row,Date.parse(row.accepted_at)+1000),"waiting");
});

test("failed receipt HTTP response is persisted and replayed on the next foreground handshake",async()=>{
 const code=await readFile(new URL("../public/cast-alerts-sw.js",import.meta.url),"utf8");
 const handlers={},rows=new Map(),sent=[];let ok=false,shows=0;
 const indexedDB={open:()=>{
   const request={result:{close(){},transaction:()=>{
     const tx={objectStore:()=>({
       put:row=>rows.set(row.id,row),delete:id=>rows.delete(id),
       getAll:()=>{const all={};queueMicrotask(()=>{all.result=[...rows.values()];all.onsuccess()});return all},
     })};
     setTimeout(()=>tx.oncomplete(),0);return tx;
   }}};
   queueMicrotask(()=>request.onsuccess());return request;
 }};
 const context=vm.createContext({
   self:{addEventListener:(t,h)=>{handlers[t]=h},registration:{showNotification:async()=>{shows++}}},
   clients:{matchAll:async()=>[]},indexedDB,AbortController,setTimeout,clearTimeout,
   fetch:async(_,options)=>{sent.push(JSON.parse(options.body));return {ok}},
 });
 vm.runInContext(code,context);
 const payload={id:alertId,receipt:makePushReceipt(alertId,subscriptionId,config.private_key)};
 let complete;handlers.push({data:{json:()=>payload},waitUntil:p=>{complete=p}});await complete;
 assert.equal(shows,1);assert.equal(rows.size,2);
 ok=true;
 handlers.message({data:{type:"FLUSH_CAST_RECEIPTS"},waitUntil:p=>{complete=p}});await complete;
 assert.equal(rows.size,0);assert.equal(shows,1);
 assert.equal(sent.length,4);
});

for (const enabled of [true,false]) test("foreground recovery preserves audience and only rotates an enabled stale-key subscription "+enabled,async()=>{
 const {reconcileCastPush}=await import("../app/cast/weekly/push-client.ts");
 const originals=new Map(["navigator","window","Notification","fetch"].map(k=>[k,Object.getOwnPropertyDescriptor(globalThis,k)]));
 const calls=[];let unsubscribed=false,rotated=false;
 const old={endpoint:"https://web.push.apple.com/old",options:{applicationServerKey:new Uint8Array([1]).buffer},
   unsubscribe:async()=>{unsubscribed=true;return true},toJSON:()=>({endpoint:"https://web.push.apple.com/old",keys:{}})};
 const renewed={endpoint:"https://web.push.apple.com/new",options:{applicationServerKey:new Uint8Array(65).fill(2).buffer},
   toJSON:()=>({endpoint:"https://web.push.apple.com/new",keys:{}})};
 const registration={active:{postMessage:(message,ports)=>{ports?.[0]?.postMessage({version:"2026-12-20.1"})}},
   update:async()=>{},pushManager:{getSubscription:async()=>old,subscribe:async()=>{rotated=true;return renewed}}};
 const globals={
   navigator:{serviceWorker:{register:async(_,options)=>{assert.equal(options.scope,"/cast/");assert.equal(options.updateViaCache,"none");return registration}}},
   window:{PushManager:function(){},Notification:{}},Notification:{permission:"granted"},
   fetch:async(_,options)=>{
     const body=JSON.parse(options.body);calls.push(body);
     return new Response(JSON.stringify(body.action==="status"&&enabled?{id:"device",audience:"all",deliveries:[]}:null),{status:200,headers:{"Content-Type":"application/json"}});
   },
 };
 try {
   for(const [k,v] of Object.entries(globals))Object.defineProperty(globalThis,k,{configurable:true,writable:true,value:v});
   const result=await reconcileCastPush(btoa(String.fromCharCode(...new Uint8Array(65).fill(2))));
   assert.equal(unsubscribed,enabled);assert.equal(rotated,enabled);
   const saved=calls.find(c=>c.action==="subscribe");
   if(enabled) {
     assert.equal(saved.audience,"all");assert.equal(saved.previousEndpoint,old.endpoint);
     assert.equal(saved.endpoint,renewed.endpoint);assert.equal(result.endpoint,renewed.endpoint);
   } else {assert.equal(saved,undefined);assert.equal(result,null)}
 } finally {
   for(const [k,descriptor] of originals) {
     if(descriptor)Object.defineProperty(globalThis,k,descriptor);else delete globalThis[k];
   }
 }
});
