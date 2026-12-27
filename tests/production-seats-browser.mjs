import {chromium} from "playwright";
import {mkdir,readFile} from "node:fs/promises";
import assert from "node:assert/strict";
const origin="https://musical-quiz-delta.vercel.app";
const all=JSON.parse(await readFile("lib/theater-seats/official-layouts.json","utf8"));
const ids=["ariake-lionking-40260057-2","kaat-notredame-09180079","mtg-phantom-09770019","sea-aladdin-09050077","kyoto-robot-09780085","craftia-cats-35030025"];
let ready=false;
for(let i=0;i<36;i++){
 try{const r=await fetch(origin+"/theater-seats",{cache:"no-store"});const html=await r.text();if(r.ok&&ids.every(id=>html.includes(id))){ready=true;break}}catch{}
 await new Promise(r=>setTimeout(r,10000));
}
assert.ok(ready,"Production must serve the newly deployed six editions");
const browser=await chromium.launch({headless:true});
try{
 await mkdir("artifacts/production-seats",{recursive:true});
 const page=await browser.newPage({viewport:{width:390,height:844}});
 const errors=[];page.on("pageerror",e=>errors.push(e.message));
 for(const id of ids){
  const l=all.find(x=>x.id===id);await page.goto(origin+"/theater-seats");
  await page.getByLabel("作品・座席図の版",{exact:true}).selectOption(l.sourceUrl.split("/").at(-1));
  for(const width of [390,1440]){
   await page.setViewportSize({width,height:width===390?844:1000});
  for(const floor of [...new Set(l.seats.map(s=>s.floor))]){
   const seat=l.seats.find(s=>s.floor===floor&&s.kind!=="standing");
   const label=seat.floor+"階"+seat.row+"列"+seat.number+"番";
   await page.getByLabel("座席番号を検索",{exact:true}).fill(label);await page.getByRole("button",{name:"座席を検索",exact:true}).click();
   const button=page.getByRole("button",{name:label+"・座席",exact:true});assert.equal(await button.getAttribute("aria-pressed"),"true");await button.click();
  }
  assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth),false);
  await page.screenshot({path:"artifacts/production-seats/"+width+"-"+id+".png",fullPage:true});
  }
  console.log("PRODUCTION_SEAT_EDITION_OK "+id+" seats="+l.seats.length);
 }
 await page.setViewportSize({width:1440,height:1000});await page.screenshot({path:"artifacts/production-seats/desktop.png",fullPage:true});
 assert.deepEqual(errors,[]);
 console.log("PRODUCTION_SEATS_BROWSER_OK: all six public editions, all floors, search and tap; no personal writes");
}finally{await browser.close()}
