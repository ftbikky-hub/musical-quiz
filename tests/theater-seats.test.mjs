import {test} from "node:test";
import assert from "node:assert/strict";
import {readFile} from "node:fs/promises";
import {seatKey,seatVisits,matchesPerformance,parseSeatSearch} from "../lib/theater-seats/model.ts";
const layouts=JSON.parse(await readFile(new URL("../lib/theater-seats/official-layouts.json",import.meta.url),"utf8"));
test("reviewed official layouts retain unique physical seat identities, source hashes and real aisle gaps",()=>{
 assert.ok(layouts.length>=1);
 for(const l of layouts){
  assert.match(l.sourceUrl,/^https:\/\/www\.shiki\.jp\/theatres\/pdf_seat\//);
  assert.match(l.sha256,/^[a-f0-9]{64}$/);
  const keys=l.seats.map(s=>seatKey(s.floor,s.row,s.number));assert.equal(new Set(keys).size,keys.length);
  assert.ok(l.seats.every(s=>s.points.length===4&&s.points.flat().every(Number.isFinite)));
 }
 const spring=layouts.find(l=>l.id==="spring-frozen-40230084");
 const has=(f,r,n)=>spring.seats.some(s=>seatKey(s.floor,s.row,s.number)===seatKey(f,r,n));
 assert.ok(has("1","3","10"));assert.ok(has("1","24","12"));assert.ok(!has("1","24","11"));assert.ok(!has("1","3","9"));
 assert.ok(!has("1","3","65"));assert.ok(has("1","14","22"),"pricing legend must not delete a numbered physical seat");
});
test("heatmap counts only confirmed attendance in the chosen matching official layout and never colors unknown seats",()=>{
 const l=layouts.find(l=>l.id==="spring-frozen-40230084");
 const r={id:"a",watched_on:"2026-12-17",work_title:l.work,theater:l.theater,attendance_status:"attended",seat_layout_id:l.id,seat_floor:"１階",seat_row:"３列",seat_number:"１４番",performance_slot:"matinee"};
 const result=seatVisits(l,[r,r,{...r,id:"b",attendance_status:"planned"},{...r,id:"c",attendance_status:"cancelled"},{...r,id:"d",watched_on:"2027-01-01"},{...r,id:"e",seat_number:"65"},{...r,id:"f",seat_layout_id:null},{...r,id:"g",work_title:"別作品"}],"2026-12-20");
 assert.equal(result.visits.get("1:3:14").length,1);assert.equal(result.unmatched,1);assert.equal(result.unassigned,1);
 assert.equal(matchesPerformance(l,l.work,"四季劇場［春］"),false,"old venue name must not imply the new venue layout");
});

test("Autumn layout omits the removed front rows and retains the printed floor/row labels",()=>{
 const autumn=layouts.find(l=>l.id==="autumn-bttf-40240092-3");
 assert.equal(autumn.seats.length,1148);
 assert.ok(autumn.seats.filter(s=>s.floor==="1").every(s=>+s.row>=3&&+s.row<=22));
 assert.equal(autumn.rowLabels.filter(l=>l.floor==="1").length,40);
 assert.ok(autumn.seats.some(s=>s.floor==="2"&&s.row==="11"));
});

test("Osaka keeps printed letter rows, actual aisles and non-selling seats distinct",()=>{
 const l=layouts.find(l=>l.id==="osaka-notredame-09210079");
 assert.equal(l.seats.length,1080);assert.equal(l.unavailableSeats.length,45);
 const has=(floor,row,number)=>l.seats.some(s=>seatKey(s.floor,s.row,s.number)===seatKey(floor,row,number));
 assert.ok(has("1","B","28"));assert.ok(has("1","U","28"));assert.ok(has("1","U","29"));
 assert.ok(has("2","M","12"));assert.ok(has("2","M","38"));assert.ok(!has("2","M","20"),"balcony centre has no M row");
 assert.ok(!has("1","U","1"),"wheelchair spaces are not normal chairs");
 for(const seat of l.unavailableSeats)assert.ok(!has(seat.floor,seat.row,seat.number));
});
test("Jiyu official charts retain the missing side row 14 and actual balcony endings",()=>{
 for(const id of ["jiyu-40080085","jiyu-40080016"]){
 const l=layouts.find(l=>l.id===id),has=(f,r,n)=>l.seats.some(s=>seatKey(s.floor,s.row,s.number)===seatKey(f,r,n));
 assert.equal(l.seats.length,512);assert.ok(has("1","14","9"));assert.ok(!has("1","14","2"));assert.ok(!has("1","14","20"));
 assert.ok(has("1","15","2"));assert.ok(has("2","3","1"));assert.ok(has("2","3","27"));
 assert.ok(has("2","1","18"));assert.ok(!has("2","1","19"));assert.ok(has("1","5","19"));
 assert.ok(!has("1","16","1"),"wheelchair spaces remain separate from normal chairs");
 }
});
test("Maihama uses printed normal ranges and keeps wheelchair bays and covered base rows separate",()=>{
 const l=layouts.find(l=>l.id==="maihama-mermaid-15730073");
 const has=(row,number)=>l.seats.some(s=>s.floor==="1"&&s.row===String(row)&&s.number===String(number));
 assert.equal(l.seats.length,1327);assert.equal(l.unavailableSeats.length,500);
 assert.ok(has(2,22));assert.ok(has(2,47));assert.ok(!has(1,39));
 assert.ok(!has(9,1));assert.ok(!has(9,2));assert.ok(!has(9,28));assert.ok(has(9,32));
 assert.ok(has(14,61));assert.ok(!has(15,61));assert.ok(!has(17,69));assert.ok(has(17,70));
 assert.ok(has(18,64));assert.ok(has(19,64));assert.ok(has(21,84),"price legends must not remove physical seats");
 assert.ok(!has(24,13));assert.ok(has(24,21));assert.ok(has(24,120));
 assert.equal(l.seats.find(s=>s.row==="2"&&s.number==="39").block,"C");
 assert.equal(l.seats.find(s=>s.row==="24"&&s.number==="61").block,"I");
 assert.ok(l.backgroundUrl);assert.ok(matchesPerformance(l,"リトルマーメイド","舞浜アンフィシアター"));
 assert.ok(!matchesPerformance(l,"美女と野獣","舞浜アンフィシアター"));
 const keys=new Set(l.seats.map(s=>seatKey(s.floor,s.row,s.number)));
 assert.ok(l.unavailableSeats.every(s=>!keys.has(seatKey(s.floor,s.row,s.number))));
});

test("seat searches preserve literal mixed column names, zero and full-width ticket text",()=>{
 assert.deepEqual(parseSeatSearch("２階２ｇ列０番","1"),{floor:"2",row:"2G",number:"0"});
 assert.deepEqual(parseSeatSearch("A1列11番","2"),{floor:"2",row:"A1",number:"11"});
 assert.deepEqual(parseSeatSearch("3階L2列20番","1"),{floor:"3",row:"L2",number:"20"});
 assert.equal(parseSeatSearch("1階3列", "1"),null);assert.equal(parseSeatSearch("不明","1"),null);
});

const additionalIds=["ariake-lionking-40260057-2","kaat-notredame-09180079","mtg-phantom-09770019","sea-aladdin-09050077","kyoto-robot-09780085","craftia-cats-35030025"];
test("all remaining official editions have vector sources, exact identifiers and distinct physical positions",async()=>{
 const sources=JSON.parse(await readFile(new URL("../lib/theater-seats/official-sources.json",import.meta.url),"utf8"));
 assert.equal(layouts.length,13);assert.equal(new Set(layouts.map(l=>l.id)).size,13);
 for(const id of additionalIds){
  const l=layouts.find(l=>l.id===id);assert.ok(l,id);
  const source=sources.find(s=>s.url===l.sourceUrl);assert.equal(source.sha256,l.sha256);assert.equal(source.interactiveVerified,true);
  const svg=await readFile(new URL("../public"+l.backgroundUrl,import.meta.url),"utf8");assert.ok(svg.includes("<svg"));assert.ok(!svg.includes("<script"));
  const positions=l.seats.map(s=>s.floor+":"+s.points.map(p=>p.map(n=>n.toFixed(2)).join(",")).join(";"));
  assert.equal(new Set(positions).size,positions.length,id+" has no duplicated physical hit targets");
  for(const s of l.unavailableSeats||[])assert.ok(!l.seats.some(a=>seatKey(a.floor,a.row,a.number)===seatKey(s.floor,s.row,s.number)));
 }
});
const has=(id,f,r,n)=>layouts.find(l=>l.id===id).seats.some(s=>seatKey(s.floor,s.row,s.number)===seatKey(f,r,n));
test("Ariake digit outlines keep both digits and its rear left block really ends at row 19",()=>{
 const id="ariake-lionking-40260057-2";assert.equal(layouts.find(l=>l.id===id).seats.length,1177);
 assert.ok(has(id,"1","14","42"));assert.ok(has(id,"2","7","38"));
 assert.ok(!has(id,"1","20","13"));assert.ok(has(id,"1","19","13"));
 assert.ok(!has(id,"1","10","1"),"wheelchair bay label is not a normal chair");
});
test("MTG retains full-width 4, two-digit seat numbers and wheelchair replacements",()=>{
 const id="mtg-phantom-09770019";assert.equal(layouts.find(l=>l.id===id).seats.length,1210);
 assert.ok(has(id,"2","1","42"));assert.ok(has(id,"1","10","5"));assert.ok(!has(id,"1","10","4"));
 assert.ok(has(id,"1","11","5"));assert.ok(!has(id,"1","11","1"));assert.ok(!has(id,"1","22","30"));
 assert.ok(has(id,"1","2","14"));assert.ok(!has(id,"1","2","4"));
});
test("KAAT preserves AL/BL side labels and standing locations without duplicate side columns",()=>{
 const id="kaat-notredame-09180079",l=layouts.find(l=>l.id===id);assert.equal(l.seats.length,1127);
 for(const row of ["L1","L2"])assert.ok(has(id,"1",row,"12"));
 assert.ok(has(id,"2","AL1","15"));assert.ok(has(id,"2","AL2","24"));
 assert.ok(has(id,"3","BL1","17"));assert.ok(has(id,"3","BL2","12"));assert.ok(has(id,"3","BR2","23"));
 assert.equal(l.seats.find(s=>s.floor==="3"&&s.row==="BL2"&&s.number==="12").kind,"standing");
 assert.ok(!has(id,"1","2","11"));assert.ok(has(id,"1","3","11"));assert.ok(!has(id,"1","9","11"));
 assert.ok(has(id,"1","23","13"));assert.ok(!has(id,"1","23","15"));
});
test("Sea excludes erased base rows instead of filling its aisle gaps or non-sale rear seats",()=>{
 const id="sea-aladdin-09050077";assert.equal(layouts.find(l=>l.id===id).seats.length,1157);
 assert.ok(has(id,"1","2","11"));assert.ok(!has(id,"1","2","9"));assert.ok(!has(id,"1","2","14"));
 assert.ok(!has(id,"1","12","3"));assert.ok(has(id,"1","12","14"));assert.ok(has(id,"1","13","1"));
 assert.ok(!has(id,"2","3","1"));assert.ok(has(id,"2","3","14"));
 for(const row of ["20","21","22"]){assert.ok(has(id,"1",row,"32"));assert.ok(!has(id,"1",row,"34"));}
});
test("Kyoto retains the four real zero seats and literal 2G through 2J row labels",()=>{
 const id="kyoto-robot-09780085";assert.equal(layouts.find(l=>l.id===id).seats.length,895);
 for(const row of ["2G","2H","2I","2J"]){assert.ok(has(id,"2",row,"0"));assert.ok(has(id,"2",row,"1"));}
 assert.ok(has(id,"1","O","7"));assert.ok(!has(id,"1","A","7"));
});
test("Craftia uses the actually printed 27 endings and keeps its R22 beneath the pricing label",()=>{
 const id="craftia-cats-35030025";assert.equal(layouts.find(l=>l.id===id).seats.length,956);
 for(const row of "JKLMNOPQRST")assert.ok(has(id,"1",row,"27"));
 assert.ok(has(id,"1","R","22"));assert.ok(!has(id,"1","R","30"));assert.ok(has(id,"1","O","42"));
 assert.ok(!has(id,"1","T","1"));assert.ok(has(id,"2","L","8"));assert.ok(!has(id,"2","L","7"));assert.ok(has(id,"2","R","7"));
});
