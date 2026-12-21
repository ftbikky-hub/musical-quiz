import {test} from "node:test";
import assert from "node:assert/strict";
import {readTicket,readCastSheet,fillMissingTicket,pendingActor} from "../lib/theater-resume/ocr.ts";
import {duplicateCandidate,summarize} from "../lib/theater-resume/model.ts";
const work="アナと雪の女王",venue="JR東日本四季劇場［春］";
test("local ticket parsing reads full-width dates, performance time, alphabet seats and face price without confirming attendance or payment",()=>{
 const r=readTicket("劇団四季\n『アナと雪の女王』\n２０２６年１２月１７日 １３：３０開演\nJR東日本四季劇場［春］\n２階Ａ列５番 Ｓ１席\n￥１２，５００",[work],[venue]);
 assert.equal(r.fields.work_title,work);assert.equal(r.fields.watched_on,"2026-12-17");assert.equal(r.fields.start_time,"13:30");assert.equal(r.fields.seat_floor,"2");assert.equal(r.fields.seat_row,"A");assert.equal(r.fields.seat_number,"5");assert.equal(r.fields.seat_class,"S1");assert.equal(r.faceAmount,12500);
 assert.equal(r.fields.attendance_status,"planned");assert.equal(r.fields.paid_amount,undefined);
});
test("OCR leaves ambiguous or missing dates, opening times and amounts for explicit review",()=>{
 const r=readTicket("『アナと雪の女王』\n2026/12/17\n2026/12/18\n12:00 開場\n13時30分 開演\n10,000円 12,500円",[work],[venue]);
 assert.equal(r.fields.watched_on,undefined);assert.equal(r.fields.start_time,"13:30");assert.equal(r.faceAmount,null);assert.ok(r.issues.length>=2);
 assert.equal(readTicket("12月17日 13:30").fields.watched_on,undefined,"no invented year");
 assert.equal(readTicket("2026/02/30").fields.watched_on,undefined);
});
test("ticket matching separates same-day performances and preserves existing payment and confirmed attendance",()=>{
 const base={id:"a",watched_on:"2026-12-17",work_title:work,theater:venue,start_time:"13:30",performance_slot:"matinee",attendance_status:"attended",paid_amount:10000};
 const r=readTicket("『アナと雪の女王』\n2026/12/17 13:30開演\nJR東日本四季劇場［春］\n12,500円",[work],[venue]);
 assert.equal(duplicateCandidate(base,{...base,...r.fields,id:"reading"}),"same");
 assert.equal(duplicateCandidate(base,{...base,...r.fields,id:"reading",start_time:"18:00",performance_slot:"soiree"}),"different");
 const merged=fillMissingTicket(base,r.fields);assert.equal(merged.paid_amount,10000);assert.equal(merged.attendance_status,"attended");
});
test("cast-sheet candidates preserve roles and dated pending lines without confirming any performer",()=>{
 const rows=readCastSheet("アナ 町島 智子（16日）\n荒巻 くるみ（17日）\n未定（18日〜20日）\n【男性アンサンブル】\n小田 春樹\n天明 藤太郎",["アナ"]);
 assert.equal(rows.length,5);assert.equal(rows[1].role_name,"アナ");assert.equal(rows[1].actor_name,"荒巻 くるみ");assert.equal(rows[1].note,"17日");assert.equal(rows[2].pending,true);assert.equal(rows[3].role_name,"男性アンサンブル");
 assert.ok(pendingActor("未定"));assert.equal(pendingActor("荒巻くるみ"),false);
 const stats=summarize([{id:"a",watched_on:"2026-12-17",work_title:work,theater:venue,performance_slot:"matinee",attendance_status:"attended",casts:rows.map(r=>({actor_name:r.actor_name,role_name:r.role_name,confirmation:"candidate"}))}],"2026-12-20");
 assert.equal(stats.actors.length,0);
});

test("currency tokens keep explicit zero and reject malformed thousands instead of reading a partial price",()=>{
 assert.equal(readTicket("0円").faceAmount,0);
 assert.equal(readTicket("￥12,50円").faceAmount,null);
 assert.equal(readTicket("12,50円").faceAmount,null);
 assert.equal(readTicket("￥12, 500").faceAmount,12500);
});
