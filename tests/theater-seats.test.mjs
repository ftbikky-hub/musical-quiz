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
