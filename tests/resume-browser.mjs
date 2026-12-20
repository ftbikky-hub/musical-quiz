import http from "node:http";
import {spawn} from "node:child_process";
import {mkdir,readFile} from "node:fs/promises";
import assert from "node:assert/strict";
import {chromium} from "playwright";
const authUser="00000000-0000-4000-8000-000000000001",user="00000000-0000-4000-8000-000000000002",other="00000000-0000-4000-8000-000000000003";
const log="00000000-0000-4000-8000-000000000010",today=new Date().toLocaleDateString("sv-SE",{timeZone:"Asia/Tokyo"});
const rows=[{id:log,user_id:user,watched_on:today,work_title:"アナと雪の女王",theater:"JR東日本四季劇場［春］",seat_layout_id:"spring-frozen-40230084",category:"その他",event_kind:"musical",attendance_status:"attended",start_time:"13:30:00",performance_slot:"matinee",paid_amount:10000,seat_floor:"1",seat_row:"3",seat_number:"14",seat_class:"S1",casts:[],photos:[],created_at:new Date().toISOString(),updated_at:new Date().toISOString()}];
const api=http.createServer(async(req,res)=>{
 let raw="";for await(const chunk of req)raw+=chunk;
 const url=new URL(req.url,"http://127.0.0.1"),body=raw?JSON.parse(raw):{};
 res.setHeader("Content-Type","application/json");res.setHeader("Access-Control-Allow-Origin","*");
 if(url.pathname==="/auth/v1/user"){
  if(req.headers.authorization==="Bearer fixture-owner")return res.end(JSON.stringify({id:authUser,email:"fixture@example.invalid",aud:"authenticated",role:"authenticated",created_at:"2026-01-01T00:00:00Z"}));
  res.statusCode=401;return res.end(JSON.stringify({message:"Invalid token"}));
 }
 let result=[];
 if(url.pathname==="/rest/v1/rpc/journal_member_for_auth")result=body.p_auth_user_id===authUser?user:body.p_auth_user_id;
 if(url.pathname==="/rest/v1/profiles")result=[{id:user,display_name:"確認用",avatar_url:null}];
 if(url.pathname==="/rest/v1/theater_logs")result=rows.filter(r=>url.searchParams.get("user_id")==="eq."+r.user_id);
 if(url.pathname==="/rest/v1/activity_records")result=[{id:"00000000-0000-4000-8000-000000000020",kind:"concert",date:today,time:null,title:"取り込み候補",venue:"試験会場",source_plan_id:null}];
 if(url.pathname==="/rest/v1/rpc/save_theater_resume"){
  assert.equal(body.p_user_id,user);const record={...body.p_doc,user_id:user,casts:[],photos:[],created_at:new Date().toISOString(),updated_at:new Date().toISOString()};
  const i=rows.findIndex(r=>r.id===record.id);if(i<0)rows.push(record);else rows[i]=record;
  result=record.id;
 }
 return res.end(JSON.stringify(result));
});
await new Promise(resolve=>api.listen(54329,"127.0.0.1",resolve));
const child=spawn(process.execPath,["node_modules/next/dist/bin/next","dev","--webpack","--hostname","127.0.0.1","--port","3000"],{env:{...process.env,NEXT_PUBLIC_SUPABASE_URL:"http://127.0.0.1:54329",NEXT_PUBLIC_SUPABASE_ANON_KEY:"fixture-anon",SUPABASE_SERVICE_ROLE_KEY:"fixture-admin"},stdio:["ignore","pipe","pipe"]});
child.stdout.on("data",chunk=>process.stdout.write(chunk));child.stderr.on("data",chunk=>process.stderr.write(chunk));
let browser;
try{
 for(let i=0;i<90;i++){try{await fetch("http://127.0.0.1:3000/login");break}catch{await new Promise(r=>setTimeout(r,1000))}}
 browser=await chromium.launch({headless:true});
 const context=await browser.newContext();
 await context.addCookies([{name:"theatre-shared-session",value:"fixture-owner",url:"http://127.0.0.1:3000",httpOnly:true,sameSite:"Lax"}]);
 const page=await context.newPage();await mkdir("artifacts/resume",{recursive:true});
 for(const [name,width,height] of [["iphone",390,844],["desktop",1440,1000]]){
  await page.setViewportSize({width,height});await page.goto("http://127.0.0.1:3000/theater-log");await page.getByRole("heading",{name:"私の観劇履歴書",exact:true}).waitFor();
  assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>window.innerWidth),false,"horizontal overflow "+name);
  await page.screenshot({path:"artifacts/resume/"+name+".png",fullPage:true});
  if(name==="iphone")console.log("RESUME_PREVIEW "+JSON.stringify({name,png:(await readFile("artifacts/resume/"+name+".png")).toString("base64")}));
 }
 await page.setViewportSize({width:390,height:844});
 await page.getByRole("button",{name:"座席マップ",exact:true}).click();
 await page.getByRole("button",{name:"1階3列14番・1回",exact:true}).click();
 await page.getByRole("link",{name:today+"　アナと雪の女王",exact:true}).waitFor();
 await page.getByRole("button",{name:"座席図を拡大",exact:true}).click();
 assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>window.innerWidth),false,"map scroll stays inside the viewport");
 await page.screenshot({path:"artifacts/resume/iphone-seat-map.png",fullPage:true});
 console.log("SEAT_MAP_PREVIEW "+JSON.stringify({png:(await readFile("artifacts/resume/iphone-seat-map.png")).toString("base64")}));
 await page.getByLabel("座席マップの階",{exact:true}).selectOption("2");
 await page.getByRole("button",{name:"2階1列14番・0回",exact:true}).waitFor();
 await page.getByRole("button",{name:"観劇履歴",exact:true}).click();
 await page.getByRole("link",{name:"＋ 手動で記録する"}).click();
 await page.getByLabel("観劇日",{exact:true}).fill(today);
 await page.getByLabel("作品名",{exact:true}).fill("ブラウザー確認");
 await page.getByLabel("劇場名",{exact:true}).fill("確認会場");
 await page.getByLabel("観劇状態",{exact:true}).selectOption("attended");
 await page.getByLabel("座席階",{exact:true}).fill("1");
 await page.getByLabel("列（英字対応）",{exact:true}).fill("A");
 await page.getByLabel("番号",{exact:true}).fill("5");
 await page.getByLabel("席種",{exact:true}).fill("S1");
 await page.getByLabel("実際の支払金額（円）",{exact:true}).fill("12500");
 await page.getByRole("button",{name:"履歴書に保存",exact:true}).click();
 await page.getByRole("heading",{name:"ブラウザー確認",exact:true}).waitFor();
 await page.getByText("1階A列5番・S1席",{exact:true}).waitFor();
 assert.equal(rows.length,2,"new record saved via server action");
 await page.getByRole("link",{name:"← 私の観劇履歴書",exact:true}).click();
 await page.locator("summary").filter({hasText:"行動記録・予定から取り込む"}).click();
 await page.locator('input[name="source"]').check();
 await page.getByRole("button",{name:"選択した候補を一括登録",exact:true}).click();
 await page.locator('input[name="source"]').waitFor({state:"detached"});
 assert.equal(rows.length,3,"source imported once");
 assert.equal(await page.locator('input[name="source"]').count(),0,"linked source removed from migration candidates");
 const stranger=await browser.newContext();
 const p=await stranger.newPage();await p.goto("http://127.0.0.1:3000/theater-log/"+log);
 assert.ok(p.url().includes("/login"),"unauthenticated log must redirect");
 const apiResult=await p.request.get("http://127.0.0.1:3000/api/activity");assert.equal(apiResult.status(),401);
 await stranger.addCookies([{name:"theatre-journal-member",value:other,url:"http://127.0.0.1:3000"}]);
 await p.goto("http://127.0.0.1:3000/theater-log/"+log);assert.ok(p.url().includes("/login"),"forged selection must not grant access");
 console.log("RESUME_BROWSER_OK: desktop/iPhone layout, real form/server action, missing-auth and forged-cookie refusal");
}finally{if(browser)await browser.close();child.kill();await new Promise(resolve=>api.close(resolve));}
