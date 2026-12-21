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
 if(url.pathname==="/rest/v1/theater_journal_people"){res.setHeader("Content-Type","application/json");return res.end(JSON.stringify({display_name:"パートナー"}))}
 if(url.pathname==="/rest/v1/profiles")result=[{id:user,display_name:"確認用",avatar_url:null}];
 if(url.pathname==="/rest/v1/theater_logs")result=rows.filter(r=>url.searchParams.get("user_id")==="eq."+r.user_id);
 if(url.pathname==="/rest/v1/theater_log_attendees")result=rows.flatMap(r=>(r.attendees||[]).map(p=>({...p,log_id:r.id,owner_id:user,person:{kind:p.kind,display_name:p.kind==="self"?"私":"パートナー"}})));
 if(url.pathname==="/rest/v1/activity_records")result=[{id:"00000000-0000-4000-8000-000000000020",kind:"concert",date:today,time:null,title:"取り込み候補",venue:"試験会場",source_plan_id:null}];
 if(url.pathname==="/rest/v1/rpc/save_theater_visit"){
  assert.equal(body.p_user_id,user);const record={...body.p_doc,user_id:user,casts:[],photos:[],created_at:new Date().toISOString(),updated_at:new Date().toISOString()};
   if(!record.attendees?.length)record.attendees=[{kind:"self",status:record.attendance_status||"planned",paid_amount:record.paid_amount,seat_floor:record.seat_floor,seat_row:record.seat_row,seat_number:record.seat_number,seat_class:record.seat_class,seat_layout_id:record.seat_layout_id}];
  const actual=record.attendees.find(p=>p.status==="attended"),primary=record.attendees.find(p=>p.kind==="self")||record.attendees[0];Object.assign(record,{attendance_status:actual?"attended":primary.status,paid_amount:primary.paid_amount,seat_floor:primary.seat_floor,seat_row:primary.seat_row,seat_number:primary.seat_number,seat_class:primary.seat_class,seat_layout_id:primary.seat_layout_id});
  const i=rows.findIndex(r=>r.id===record.id);if(i<0)rows.push(record);else rows[i]=record;
  result=record.id;
 }
 return res.end(JSON.stringify(result));
});
await new Promise(resolve=>api.listen(54329,"127.0.0.1",resolve));
const {execFileSync}=await import("node:child_process");execFileSync(process.execPath,["scripts/prepare-ocr-assets.mjs"]);
const child=spawn(process.execPath,["node_modules/next/dist/bin/next","dev","--webpack","--hostname","127.0.0.1","--port","3000"],{env:{...process.env,NEXT_PUBLIC_SUPABASE_URL:"http://127.0.0.1:54329",NEXT_PUBLIC_SUPABASE_ANON_KEY:"fixture-anon",SUPABASE_SERVICE_ROLE_KEY:"fixture-admin"},stdio:["ignore","pipe","pipe"]});
child.stdout.on("data",chunk=>process.stdout.write(chunk));child.stderr.on("data",chunk=>process.stderr.write(chunk));
let browser;
try{
 for(let i=0;i<90;i++){try{await fetch("http://127.0.0.1:3000/login");break}catch{await new Promise(r=>setTimeout(r,1000))}}
 browser=await chromium.launch({headless:true});
 const context=await browser.newContext();
 await context.addCookies([{name:"theatre-shared-session",value:"fixture-owner",url:"http://127.0.0.1:3000",httpOnly:true,sameSite:"Lax"}]);
 const page=await context.newPage();await mkdir("artifacts/resume",{recursive:true});
 for(const [name,width,height] of [["iphone",390,844],["iphone-small",375,667],["ipad",820,1180],["desktop",1440,1000]]){
  await page.setViewportSize({width,height});await page.goto("http://127.0.0.1:3000/theater-log");await page.getByRole("heading",{name:"私の観劇履歴書",exact:true}).waitFor();
  assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>window.innerWidth),false,"horizontal overflow "+name);
  await page.screenshot({path:"artifacts/resume/"+name+".png",fullPage:true});
  if(name==="iphone")console.log("RESUME_PREVIEW "+JSON.stringify({name,png:(await readFile("artifacts/resume/"+name+".png")).toString("base64")}));
 }
 await page.setViewportSize({width:390,height:844});
 await page.getByRole("button",{name:"座席マップ",exact:true}).click();
 await page.getByRole("button",{name:"1階3列14番・1回",exact:true}).click();
 await page.getByRole("link",{name:today+"　アナと雪の女王",exact:true}).waitFor();
 const official=JSON.parse(await readFile("lib/theater-seats/official-layouts.json","utf8")),blocked=official.find(l=>l.id==="spring-frozen-40230084").unavailableSeats[0];
 await page.getByLabel("座席番号を検索",{exact:true}).fill(blocked.floor+"階"+blocked.row+"列"+blocked.number+"番");
 await page.getByRole("button",{name:"座席を検索",exact:true}).click();
 await page.getByText("この席は公式図で非販売席です",{exact:true}).waitFor();
 await page.getByLabel("座席番号を検索",{exact:true}).fill("1階3列999番");
 await page.getByRole("button",{name:"座席を検索",exact:true}).click();
 await page.getByText("この版に一致する座席がありません",{exact:true}).waitFor();
 await page.getByRole("button",{name:"座席図を拡大",exact:true}).click();
 assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>window.innerWidth),false,"map scroll stays inside the viewport");
 await page.screenshot({path:"artifacts/resume/iphone-seat-map.png",fullPage:true});
 console.log("SEAT_MAP_PREVIEW "+JSON.stringify({png:(await readFile("artifacts/resume/iphone-seat-map.png")).toString("base64")}));
 await page.getByLabel("座席マップの階",{exact:true}).selectOption("2");
 await page.getByRole("button",{name:"2階1列14番・0回",exact:true}).waitFor();
 await page.getByLabel("劇場・座席図の版",{exact:true}).selectOption("osaka-notredame-09210079");
 await page.getByRole("button",{name:"1階B列28番・0回",exact:true}).waitFor();
 await page.getByLabel("座席マップの階",{exact:true}).selectOption("2");
 await page.getByRole("button",{name:"2階M列38番・0回",exact:true}).waitFor();
 assert.equal(await page.getByRole("button",{name:"2階M列20番・0回",exact:true}).count(),0);
 await page.screenshot({path:"artifacts/resume/iphone-osaka.png",fullPage:true});
 console.log("OSAKA_MAP_PREVIEW "+JSON.stringify({png:(await readFile("artifacts/resume/iphone-osaka.png")).toString("base64")}));
 await page.getByLabel("劇場・座席図の版",{exact:true}).selectOption("maihama-mermaid-15730073");
 await page.getByRole("button",{name:"1階18列64番・0回",exact:true}).click();
 await page.getByRole("heading",{name:"1・18・64 の観劇履歴（0回）",exact:true}).waitFor();
 assert.equal(await page.getByRole("button",{name:"1階9列1番・0回",exact:true}).count(),0,"wheelchair bay label is not a seat");
 await page.getByLabel("座席番号を検索",{exact:true}).fill("1階24列13番");
 await page.getByRole("button",{name:"座席を検索",exact:true}).click();
 await page.getByText("この席は公式図で非販売席です",{exact:true}).waitFor();
 assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>window.innerWidth),false,"Maihama diagram stays within the phone viewport");
 await page.screenshot({path:"artifacts/resume/iphone-maihama.png",fullPage:true});
 console.log("MAIHAMA_MAP_PREVIEW "+JSON.stringify({png:(await readFile("artifacts/resume/iphone-maihama.png")).toString("base64")}));
 await page.getByRole("button",{name:"観劇記録",exact:true}).click();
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
 for(const [mode,title] of [["partner","相棒の舞台"],["both","二人の舞台"]]){
  await page.goto("http://127.0.0.1:3000/theater-log/new");
  await page.getByLabel("観劇日",{exact:true}).fill(today);await page.getByLabel("作品名",{exact:true}).fill(title);
  await page.getByLabel("観劇者",{exact:true}).selectOption(mode);
  await page.getByLabel("パートナーの観劇状態",{exact:true}).selectOption("attended");
  await page.getByLabel("パートナーの番号",{exact:true}).fill("6");
  await page.getByLabel("パートナーの実際の支払金額（円）",{exact:true}).fill("8000");
  if(mode==="both"){await page.getByLabel("観劇状態",{exact:true}).selectOption("attended");await page.getByLabel("番号",{exact:true}).fill("5");}
  await page.getByRole("button",{name:"履歴書に保存",exact:true}).click();
  await page.getByRole("heading",{name:title,exact:true}).waitFor();
  const saved=rows.find(r=>r.work_title===title);assert.equal(saved.attendees.length,mode==="both"?2:1);
  assert.equal(saved.attendees.find(p=>p.kind==="partner").paid_amount,8000);
 }
 await page.goto("http://127.0.0.1:3000/theater-log");
 await page.getByRole("button",{name:"観劇記録",exact:true}).click();
 await page.locator("summary").filter({hasText:"行動記録・予定から取り込む"}).click();
 await page.locator('input[name="source"]').check();
 await page.getByRole("button",{name:"選択した候補を一括登録",exact:true}).click();
 await page.locator('input[name="source"]').waitFor({state:"detached"});
 assert.equal(rows.length,5,"source imported once");
 assert.equal(await page.locator('input[name="source"]').count(),0,"linked source removed from migration candidates");
 await page.getByLabel("表示する記録",{exact:true}).selectOption("all");
 await page.getByText("38,500円",{exact:true}).waitFor();
 await page.getByLabel("表示する記録",{exact:true}).selectOption("partner");
 await page.getByText("16,000円",{exact:true}).waitFor();
 await page.getByLabel("表示する記録",{exact:true}).selectOption("together");
 await page.getByRole("button",{name:"集計・年鑑",exact:true}).click();
 const downloading=page.waitForEvent("download");await page.getByRole("button",{name:"年鑑を画像で保存",exact:true}).click();
 const download=await downloading;assert.equal(download.suggestedFilename(),"theatre-yearbook.png");
 const png=await readFile(await download.path());assert.equal(png.readUInt32BE(16),1080);assert.equal(png.readUInt32BE(20),1440);
 await page.goto("http://127.0.0.1:3000/theater-log/read?log="+log);
 const data=await page.evaluate(async(day)=>{
  await document.fonts.ready;const c=document.createElement("canvas");c.width=1600;c.height=850;const x=c.getContext("2d");x.fillStyle="white";x.fillRect(0,0,c.width,c.height);x.fillStyle="black";x.font='44px "Noto Sans CJK JP", sans-serif';
  ["公演名：アナと雪の女王",day+" 13:30 開演","会場：JR東日本四季劇場［春］","座席：1階 3列 14番","席種：S1席","券面金額：12,500円"].forEach((t,i)=>x.fillText(t,80,110+i*105));
  return c.toDataURL("image/png").split(",")[1];
 },today);
 let uploaded=false;page.on("request",req=>{if(req.method()==="POST"&&(/storage|upload/.test(req.url())||req.postData()?.includes("data:image/")))uploaded=true});
 await page.getByLabel("画像を選ぶ",{exact:true}).setInputFiles({name:"ticket.png",mimeType:"image/png",buffer:Buffer.from(data,"base64")});
 await page.getByText("読み取り完了",{exact:true}).waitFor({timeout:120000});
 const recognized=await page.getByLabel("購入メール・チケット情報・読取テキスト",{exact:true}).inputValue();
 assert.ok(recognized.includes("13:30"),"real local OCR reads the opening time");
 await page.getByRole("button",{name:"登録内容を確認・修正",exact:true}).click();
 await page.getByRole("heading",{name:"保存前の確認",exact:true}).waitFor();
 assert.equal(await page.getByLabel("実際の支払金額（円）",{exact:true}).inputValue(),"10000","OCR must preserve actual paid amount");
 assert.equal(uploaded,false,"OCR never uploads the reading image");
 assert.equal(rows.length,5,"OCR review creates no new record");
 await page.getByRole("button",{name:"履歴書に保存",exact:true}).click();
 await page.getByRole("heading",{name:"アナと雪の女王",exact:true}).waitFor();
 assert.equal(rows.length,5,"OCR edit reuses original performance");
 const stranger=await browser.newContext();
 const p=await stranger.newPage();await p.goto("http://127.0.0.1:3000/theater-log/"+log);
 assert.ok(p.url().includes("/login"),"unauthenticated log must redirect");
 const apiResult=await p.request.get("http://127.0.0.1:3000/api/activity");assert.equal(apiResult.status(),401);
 await stranger.addCookies([{name:"theatre-journal-member",value:other,url:"http://127.0.0.1:3000"}]);
 await p.goto("http://127.0.0.1:3000/theater-log/"+log);assert.ok(p.url().includes("/login"),"forged selection must not grant access");
 console.log("RESUME_BROWSER_OK: desktop/iPhone layout, real form/server action, missing-auth and forged-cookie refusal");
}finally{if(browser)await browser.close();child.kill();await new Promise(resolve=>api.close(resolve));}
