import http from "node:http";
import {spawn} from "node:child_process";
import {mkdir,readFile} from "node:fs/promises";
import assert from "node:assert/strict";
import {chromium} from "playwright";
const authUser="00000000-0000-4000-8000-000000000001",user="00000000-0000-4000-8000-000000000002",other="00000000-0000-4000-8000-000000000003";
const log="00000000-0000-4000-8000-000000000010",today=new Date().toLocaleDateString("sv-SE",{timeZone:"Asia/Tokyo"});
const rows=[{id:log,user_id:user,watched_on:today,work_title:"アナと雪の女王",theater:"JR東日本四季劇場［春］",seat_layout_id:"spring-frozen-40230084",category:"その他",event_kind:"musical",attendance_status:"attended",start_time:"13:30:00",performance_slot:"matinee",paid_amount:10000,seat_floor:"1",seat_row:"3",seat_number:"14",seat_class:"S1",casts:[],photos:[],created_at:new Date().toISOString(),updated_at:new Date().toISOString()}];
const official=JSON.parse(await readFile("lib/theater-seats/official-layouts.json","utf8"));
const catalog=[],aliases=[],pairs=[],sources=[],planTickets=[];
const cid=n=>"10000000-0000-4000-8000-"+String(n).padStart(12,"0");
function entry(kind,name,create=true){let e=catalog.find(e=>e.kind===kind&&(e.name===name||e.kind==="work"&&name==="アナ雪"&&e.name==="アナと雪の女王"));if(!e&&create){e={id:cid(catalog.length+1),kind,name,owner_id:null};catalog.push(e);aliases.push({id:cid(100+aliases.length),entry_id:e.id,alias:name,owner_id:null});}return e;}
for(const l of official){const w=entry("work",l.work),t=entry("theater",l.theater);pairs.push({id:cid(300+pairs.length),work_id:w.id,theater_id:t.id,owner_id:null})}
const frozen=entry("work","アナと雪の女王"),spring=entry("theater","JR東日本四季劇場［春］");aliases.push({id:cid(500),entry_id:frozen.id,alias:"アナ雪",owner_id:null});
Object.assign(rows[0],{catalog_work_id:frozen.id,catalog_theater_id:spring.id});
const planId="00000000-0000-4000-8000-000000000030",plans=[{id:planId,user_id:user,title:"アナと雪の女王",venue:"JR東日本四季劇場［春］",date:today,time:"13:30:00",kind:"theatre",status:"planned",memo:"",url:"",source_uid:"calendar-fixture",work_id:null}];
const candidates=[{id:"00000000-0000-4000-8000-000000000020",kind:"concert",date:today,time:null,title:"取り込み候補",venue:"試験会場",source_plan_id:null},{id:"00000000-0000-4000-8000-000000000021",kind:"theatre",date:today,time:"13:30",title:"アナ雪",venue:rows[0].theater,source_plan_id:null},{id:"00000000-0000-4000-8000-000000000022",kind:"concert",date:today,time:null,title:"再試行する候補",venue:"試験会場",source_plan_id:null}];
let failedOnce=false;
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
 if(url.pathname==="/rest/v1/activity_records")result=candidates;
 if(url.pathname==="/rest/v1/theater_catalog_entries")result=catalog;
 if(url.pathname==="/rest/v1/theater_catalog_aliases")result=aliases;
 if(url.pathname==="/rest/v1/theater_catalog_pairs")result=pairs;
 if(url.pathname==="/rest/v1/theater_log_sources")result=sources;
 if(url.pathname==="/rest/v1/theater_plan_tickets")result=planTickets.filter(t=>!url.searchParams.has("plan_id")||url.searchParams.get("plan_id")==="eq."+t.plan_id);
 if(url.pathname==="/rest/v1/personal_plans"){result=plans.filter(p=>(!url.searchParams.has("id")||url.searchParams.get("id")==="eq."+p.id)&&url.searchParams.get("user_id")==="eq."+p.user_id);if(req.method==="PATCH"){Object.assign(result[0]||{},body)}if(req.headers.accept?.includes("vnd.pgrst.object"))result=result[0]||null;}
 if(url.pathname==="/rest/v1/rpc/resolve_theater_catalog")result=entry(body.p_kind,body.p_name).id;
 if(url.pathname==="/rest/v1/rpc/save_theater_plan_tickets"){assert.equal(body.p_owner,user);assert.ok(plans.some(p=>p.id===body.p_plan&&p.user_id===user));for(const p of body.p_seats){const current=plans.find(x=>x.id===body.p_plan);const t={owner_id:user,plan_id:body.p_plan,kind:p.kind,work_id:entry("work",current.title).id,theater_id:entry("theater",current.venue).id,performance_date:today,start_time:"13:30",layout_id:body.p_layout,...p};const i=planTickets.findIndex(t=>t.plan_id===body.p_plan&&t.kind===p.kind);if(i<0)planTickets.push(t);else planTickets[i]=t;}result=null;}

 if(url.pathname==="/rest/v1/rpc/save_theater_catalog_visit"){
  assert.equal(body.p_user_id,user);
  if(body.p_doc.work_title==="再試行する候補"&&!failedOnce){failedOnce=true;res.statusCode=400;return res.end(JSON.stringify({code:"23514",message:"controlled first attempt failure"}))}
  const w=entry("work",body.p_doc.work_title),t=body.p_doc.theater?entry("theater",body.p_doc.theater):null;
  const existing=rows.find(r=>r.id===body.p_doc.id)||rows.find(r=>r.catalog_work_id===w.id&&r.catalog_theater_id===t?.id&&r.watched_on===body.p_doc.watched_on&&(r.start_time||"").slice(0,5)===(body.p_doc.start_time||"").slice(0,5));
  const duplicate=!!existing&&existing.id!==body.p_doc.id;
  const rid=existing?.id||body.p_doc.id;for(const [kind,id]of [["activity",body.p_doc.source_activity_id],["plan",body.p_doc.source_plan_id]])if(id&&!sources.some(s=>s.source_id===id))sources.push({owner_id:user,log_id:rid,source_kind:kind,source_id:id});
  if(duplicate)return res.end(JSON.stringify({id:rid,disposition:"skipped"}));
  const record={...body.p_doc,work_title:w.name,theater:t?.name||null,catalog_work_id:w.id,catalog_theater_id:t?.id||null,user_id:user,casts:[],photos:[],created_at:new Date().toISOString(),updated_at:new Date().toISOString()};
   if(!record.attendees?.length)record.attendees=[{kind:"self",status:record.attendance_status||"planned",paid_amount:record.paid_amount,seat_floor:record.seat_floor,seat_row:record.seat_row,seat_number:record.seat_number,seat_class:record.seat_class,seat_layout_id:record.seat_layout_id}];
  const actual=record.attendees.find(p=>p.status==="attended"),primary=record.attendees.find(p=>p.kind==="self")||record.attendees[0];Object.assign(record,{attendance_status:actual?"attended":primary.status,paid_amount:primary.paid_amount,seat_floor:primary.seat_floor,seat_row:primary.seat_row,seat_number:primary.seat_number,seat_class:primary.seat_class,seat_layout_id:primary.seat_layout_id});
  const i=rows.findIndex(r=>r.id===record.id);if(i<0)rows.push(record);else rows[i]=record;
  result={id:record.id,disposition:existing?"updated":"created"};
 }
 return res.end(JSON.stringify(result));
});
await new Promise(resolve=>api.listen(54329,"127.0.0.1",resolve));
const {execFileSync}=await import("node:child_process");execFileSync(process.execPath,["scripts/prepare-ocr-assets.mjs"]);
const nextEnv={...process.env,NEXT_PUBLIC_SUPABASE_URL:"http://127.0.0.1:54329",NEXT_PUBLIC_SUPABASE_ANON_KEY:"fixture-anon",SUPABASE_SERVICE_ROLE_KEY:"fixture-admin"};
await new Promise((resolve,reject)=>{
 const build=spawn(process.execPath,["node_modules/next/dist/bin/next","build","--webpack"],{env:nextEnv,stdio:"inherit"});
 build.on("error",reject);build.on("exit",code=>code===0?resolve():reject(new Error("Production fixture build failed: "+code)));
});
const child=spawn(process.execPath,["node_modules/next/dist/bin/next","start","--hostname","127.0.0.1","--port","3000"],{env:nextEnv,stdio:["ignore","pipe","pipe"]});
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

 }
 await page.setViewportSize({width:390,height:844});
 await page.getByRole("button",{name:"座席マップ",exact:true}).click();
 await page.getByRole("button",{name:"1階3列14番・1回",exact:true}).click();
 await page.getByRole("link",{name:today+"　アナと雪の女王",exact:true}).waitFor();
 const blocked=official.find(l=>l.id==="spring-frozen-40230084").unavailableSeats[0];
 await page.getByLabel("座席番号を検索",{exact:true}).fill(blocked.floor+"階"+blocked.row+"列"+blocked.number+"番");
 await page.getByRole("button",{name:"座席を検索",exact:true}).click();
 await page.getByText("この席は公式図で非販売席です",{exact:true}).waitFor();
 await page.getByLabel("座席番号を検索",{exact:true}).fill("1階3列999番");
 await page.getByRole("button",{name:"座席を検索",exact:true}).click();
 await page.getByText("この版に一致する座席がありません",{exact:true}).waitFor();
 await page.getByRole("button",{name:"座席図を拡大",exact:true}).click();
 assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>window.innerWidth),false,"map scroll stays inside the viewport");
 await page.screenshot({path:"artifacts/resume/iphone-seat-map.png",fullPage:true});

 await page.getByLabel("座席マップの階",{exact:true}).selectOption("2");
 await page.getByRole("button",{name:"2階1列14番・0回",exact:true}).waitFor();
 await page.getByLabel("劇場・座席図の版",{exact:true}).selectOption("osaka-notredame-09210079");
 await page.getByRole("button",{name:"1階B列28番・0回",exact:true}).waitFor();
 await page.getByLabel("座席マップの階",{exact:true}).selectOption("2");
 await page.getByRole("button",{name:"2階M列38番・0回",exact:true}).waitFor();
 assert.equal(await page.getByRole("button",{name:"2階M列20番・0回",exact:true}).count(),0);
 await page.screenshot({path:"artifacts/resume/iphone-osaka.png",fullPage:true});

 await page.getByLabel("劇場・座席図の版",{exact:true}).selectOption("maihama-mermaid-15730073");
 await page.getByRole("button",{name:"1階18列64番・0回",exact:true}).click();
 await page.getByRole("heading",{name:"1・18・64 の観劇履歴（0回）",exact:true}).waitFor();
 assert.equal(await page.getByRole("button",{name:"1階9列1番・0回",exact:true}).count(),0,"wheelchair bay label is not a seat");
 await page.getByLabel("座席番号を検索",{exact:true}).fill("1階24列13番");
 await page.getByRole("button",{name:"座席を検索",exact:true}).click();
 await page.getByText("この席は公式図で非販売席です",{exact:true}).waitFor();
 assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>window.innerWidth),false,"Maihama diagram stays within the phone viewport");
 await page.screenshot({path:"artifacts/resume/iphone-maihama.png",fullPage:true});

 await page.getByRole("button",{name:"観劇記録",exact:true}).click();
 await page.getByRole("link",{name:"＋ 手動で記録する"}).click();
 await page.getByLabel("観劇日",{exact:true}).fill(today);
 await page.getByLabel("作品名",{exact:true}).fill("ブラウザー確認");await page.getByRole("button",{name:"候補にない作品「ブラウザー確認」を新規追加",exact:true}).click();
 await page.getByLabel("劇場名",{exact:true}).fill("確認会場");await page.getByRole("button",{name:"候補にない劇場「確認会場」を新規追加",exact:true}).click();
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
  await page.getByLabel("観劇日",{exact:true}).fill(today);await page.getByLabel("作品名",{exact:true}).fill(title);await page.getByRole("button",{name:"候補にない作品「"+title+"」を新規追加",exact:true}).click();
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
 for(const box of await page.locator('input[type="checkbox"][name="source"]').all())await box.check();
 await page.route("**/api/theater-log/import",async route=>{await new Promise(r=>setTimeout(r,150));await route.continue()});
 const requests=[];page.on("request",r=>{if(r.method()==="POST"&&r.url().endsWith("/api/theater-log/import"))requests.push(r)});
 await page.getByRole("button",{name:"選択した候補を一括登録",exact:true}).click();
 await page.locator('form[aria-busy="true"]').evaluate(form=>form.requestSubmit());
 await page.getByText(/成功 1.*失敗 1.*重複.*2/).waitFor().catch(async e=>{console.log("IMPORT_RESULT",await page.locator("form[aria-busy]").innerText());throw e});
 assert.equal(requests.length,2,"four candidates are sent in bounded chunks");
 assert.equal(rows.length,5,"one source imported, duplicate performance reused");
 await page.getByRole("button",{name:"選択した候補を一括登録",exact:true}).click();
 await page.getByText(/成功 1.*失敗 0/).waitFor();
 assert.equal(rows.length,6,"failed selection can be retried independently");
 assert.equal(sources.filter(s=>s.source_id===candidates[0].id).length,1,"source provenance is unique");
 const repeat=await page.request.post("http://127.0.0.1:3000/api/theater-log/import",{headers:{Origin:"http://127.0.0.1:3000"},data:{sources:["activity:"+candidates[0].id]}});
 assert.equal((await repeat.json()).items[0].status,"skipped");
 const savedCount=rows.length;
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
 assert.equal(rows.length,savedCount,"OCR review creates no new record");
 await page.getByRole("button",{name:"履歴書に保存",exact:true}).click();
 await page.getByRole("heading",{name:"アナと雪の女王",exact:true}).waitFor();
 assert.equal(rows.length,savedCount,"OCR edit reuses original performance");
 await page.goto("http://127.0.0.1:3000/plans/"+planId+"/edit");
 await page.getByLabel("作品名",{exact:true}).fill("アナ雪");
 await page.getByRole("option",{name:"アナと雪の女王",exact:true}).click();
 await page.getByRole("button",{name:"予定を保存する",exact:true}).click();
 await page.waitForURL("http://127.0.0.1:3000/plans");
 assert.equal(plans[0].catalog_work_id,frozen.id,"manual plan edit attaches the existing master");
 assert.equal(plans[0].source_uid,"calendar-fixture","manual master selection preserves calendar identity");
 await page.goto("http://127.0.0.1:3000/theater-seats?plan="+planId);
 await page.getByLabel("登録する座席",{exact:true}).selectOption("both");
 await page.getByRole("button",{name:/^私：/}).click();
 await page.getByRole("button",{name:"1階3列14番・座席",exact:true}).click();
 await page.getByRole("button",{name:/^パートナー：/}).click();
 await page.getByRole("button",{name:"1階3列15番・座席",exact:true}).click();
 await page.getByLabel("この公演の座席図の版を確認しました",{exact:true}).check();
 await page.getByRole("button",{name:"選択した座席を保存",exact:true}).click();
 await page.getByText("座席を保存しました",{exact:true}).waitFor();
 assert.equal(planTickets.length,2);assert.equal(plans[0].source_uid,"calendar-fixture");
 await page.reload();await page.getByRole("button",{name:"1階3列14番・登録済み（私）",exact:true}).waitFor();
 await page.getByRole("button",{name:"1階3列15番・登録済み（パートナー）",exact:true}).waitFor();
 assert.equal(rows[0].paid_amount,10000,"seat saving preserves payment");
 await page.screenshot({path:"artifacts/resume/iphone-planned-seats.png",fullPage:true});
 console.log("PLANNED_SEATS_PREVIEW "+(await readFile("artifacts/resume/iphone-planned-seats.png")).toString("base64"));
 const stranger=await browser.newContext();
 const p=await stranger.newPage();await p.goto("http://127.0.0.1:3000/theater-log/"+log);
 assert.ok(p.url().includes("/login"),"unauthenticated log must redirect");
 const apiResult=await p.request.get("http://127.0.0.1:3000/api/activity");assert.equal(apiResult.status(),401);
 await stranger.addCookies([{name:"theatre-journal-member",value:other,url:"http://127.0.0.1:3000"}]);
 await p.goto("http://127.0.0.1:3000/theater-log/"+log);assert.ok(p.url().includes("/login"),"forged selection must not grant access");
 await p.goto("http://127.0.0.1:3000/theater-seats");await p.getByRole("heading",{name:"劇場座席表",exact:true}).waitFor();
 assert.ok(!p.url().includes("login"),"official directory is public");
 await p.setViewportSize({width:390,height:844});
 await p.getByLabel("地域",{exact:true}).selectOption("関東");
 await p.getByLabel("劇場・作品を検索",{exact:true}).fill("アナと雪");
 await p.getByLabel("作品・座席図の版",{exact:true}).selectOption("40230084.pdf");
 await p.getByRole("button",{name:"1階3列14番・座席",exact:true}).click();
 assert.equal(await p.evaluate(()=>document.documentElement.scrollWidth>innerWidth),false);
 assert.equal((await p.request.get("http://127.0.0.1:3000/api/theater-log/catalog")).status(),401);
 assert.equal((await p.request.post("http://127.0.0.1:3000/api/theater-log/import",{headers:{Origin:"http://127.0.0.1:3000"},data:{sources:["activity:"+candidates[0].id]}})).status(),401);
 assert.equal((await page.request.post("http://127.0.0.1:3000/api/theater-log/import",{headers:{Origin:"https://other.invalid"},data:{sources:["activity:"+candidates[0].id]}})).status(),403);

 // Every newly verified official edition must work through the existing public map and owned plan flow.
 const addedIds=["ariake-lionking-40260057-2","kaat-notredame-09180079","mtg-phantom-09770019","sea-aladdin-09050077","kyoto-robot-09780085","craftia-cats-35030025"];
 const originalPlan={...plans[0]},originalSeats=structuredClone(planTickets.filter(t=>t.plan_id===planId));
 for(const id of addedIds){
  const layout=official.find(l=>l.id===id);assert.ok(layout,id);
  await p.goto("http://127.0.0.1:3000/theater-seats");
  await p.getByLabel("作品・座席図の版",{exact:true}).selectOption(layout.sourceUrl.split("/").at(-1));
  for(const floor of [...new Set(layout.seats.map(s=>s.floor))]){
   await p.getByLabel("座席マップの階",{exact:true}).selectOption(floor);
   const seat=layout.seats.find(s=>s.floor===floor&&s.kind!=="standing");
   const query=seat.floor+"階"+seat.row+"列"+seat.number+"番";
   await p.getByLabel("座席番号を検索",{exact:true}).fill(query);
   await p.getByRole("button",{name:"座席を検索",exact:true}).click();
   const target=p.getByRole("button",{name:query+"・座席",exact:true});
   assert.equal(await target.getAttribute("aria-pressed"),"true",id+" searchable "+query);
   await target.click();
   assert.equal(await target.getAttribute("d"),seat.path||"M"+seat.points.map(q=>q.join(",")).join(" L")+" Z",id+" tap overlays the official coordinate");
  }
  if(id==="kyoto-robot-09780085"){
   await p.getByLabel("座席番号を検索",{exact:true}).fill("２階２Ｇ列０番");
   await p.getByRole("button",{name:"座席を検索",exact:true}).click();
   assert.equal(await p.getByRole("button",{name:"2階2G列0番・座席",exact:true}).getAttribute("aria-pressed"),"true");
  }
  const standing=layout.seats.find(s=>s.kind==="standing");
  if(standing){
   await p.getByLabel("座席番号を検索",{exact:true}).fill(standing.floor+"階"+standing.row+"列"+standing.number+"番");
   await p.getByRole("button",{name:"座席を検索",exact:true}).click();
   await p.getByRole("button",{name:standing.floor+"階"+standing.row+"列"+standing.number+"番・立見位置",exact:true}).click();
   await p.getByRole("heading",{name:/（立見）/}).waitFor();
  }
  await p.getByLabel("座席図の倍率",{exact:true}).selectOption("3");
  assert.equal(await p.evaluate(()=>document.documentElement.scrollWidth>innerWidth),false,id+" phone zoom stays within the map");
  await p.screenshot({path:"artifacts/resume/iphone-"+id+".png",fullPage:true});
  await p.setViewportSize({width:1440,height:1000});
  await p.getByRole("button",{name:"座席を検索",exact:true}).click();
  assert.equal(await p.evaluate(()=>document.documentElement.scrollWidth>innerWidth),false,id+" desktop map stays contained");
  await p.screenshot({path:"artifacts/resume/desktop-"+id+".png",fullPage:true});
  await p.setViewportSize({width:390,height:844});
  const preferred=id==="kyoto-robot-09780085"?layout.seats.filter(s=>s.floor==="2"&&s.row==="2G"&&["0","1"].includes(s.number)):layout.seats.filter(s=>s.floor==="1"&&s.kind!=="standing").slice(0,2);
  assert.equal(preferred.length,2);
  const targetPlanId=cid(800+addedIds.indexOf(id)),sourceUid="calendar-"+id;
  plans.push({...originalPlan,id:targetPlanId,title:layout.work,venue:layout.theater,catalog_work_id:entry("work",layout.work).id,catalog_theater_id:entry("theater",layout.theater).id,source_uid:sourceUid});
  await page.goto("http://127.0.0.1:3000/theater-seats?plan="+targetPlanId);
  await page.getByLabel("登録する座席",{exact:true}).selectOption("both");
  for(const [index,kind] of ["self","partner"].entries()){
   const seat=preferred[index];
   await page.getByRole("button",{name:kind==="self"?/^私：/:/^パートナー：/}).click();
   await page.getByLabel("座席番号を検索",{exact:true}).fill(seat.floor+"階"+seat.row+"列"+seat.number+"番");
   await page.getByRole("button",{name:"座席を検索",exact:true}).click();
  }
  await page.getByLabel("この公演の座席図の版を確認しました",{exact:true}).check();
  await page.getByRole("button",{name:"選択した座席を保存",exact:true}).click();
  await page.getByText("座席を保存しました",{exact:true}).waitFor();
  assert.equal(planTickets.filter(t=>t.plan_id===targetPlanId).length,2,id+" one ticket per attendee");
  for(const [index,kind] of ["self","partner"].entries()){
   const stored=planTickets.find(t=>t.plan_id===targetPlanId&&t.kind===kind),seat=preferred[index];
   assert.equal(stored.seat_number,seat.number);assert.equal(stored.seat_row,seat.row);assert.equal(stored.seat_floor,seat.floor);assert.equal(stored.layout_id,id);
  }
  await page.reload();
  for(const [index,who] of ["私","パートナー"].entries()){
   const seat=preferred[index];await page.getByLabel("座席マップの階",{exact:true}).selectOption(seat.floor);
   await page.getByRole("button",{name:seat.floor+"階"+seat.row+"列"+seat.number+"番・登録済み（"+who+"）",exact:true}).waitFor();
  }
  await page.setViewportSize({width:1440,height:1000});
  await page.getByRole("button",{name:"選択した座席を保存",exact:true}).waitFor();
  assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth),false,id+" desktop plan picker stays contained");
  await page.screenshot({path:"artifacts/resume/desktop-plan-"+id+".png",fullPage:true});
  await page.setViewportSize({width:390,height:844});
  assert.equal(plans.find(p=>p.id===targetPlanId).source_uid,sourceUid,id+" seat saving preserves calendar provenance");
  assert.equal(rows[0].paid_amount,10000,id+" existing payment untouched");
  assert.equal(rows.length,savedCount,id+" selecting seats creates no attendance record");
  console.log("OFFICIAL_EDITION_BROWSER_OK "+id+" floors="+[...new Set(layout.seats.map(s=>s.floor))].join(",")+" seats="+layout.seats.length);
 }
 assert.deepEqual(plans[0],originalPlan,"existing calendar-linked plan unchanged");
 assert.deepEqual(planTickets.filter(t=>t.plan_id===planId),originalSeats,"existing attendees and seats unchanged");

 const missing=await page.goto("http://127.0.0.1:3000/theater-seats?plan="+other);assert.equal(missing.status(),404);
 console.log("RESUME_BROWSER_OK: desktop/iPhone layout, real form/server action, missing-auth and forged-cookie refusal");
}finally{if(browser)await browser.close();child.kill();await new Promise(resolve=>api.close(resolve));}
