import {test} from "node:test";
import assert from "node:assert/strict";
import {audienceRecords,ticketTotals,summarize,yearbookFacts,validateAttendeeSeats,castHistoryFor,seatLabel} from "../lib/theater-resume/model.ts";
const day="2026-12-20",base={id:"one",watched_on:day,work_title:"作品",theater:"劇場",performance_slot:"matinee",event_kind:"musical",casts:[{actor_name:"俳優",role_name:"役",confirmation:"confirmed"}]};
test("shared performance counted once, each attendee once, unknown price remains missing",()=>{
 const rows=[{...base,attendees:[{kind:"self",status:"attended",paid_amount:10000},{kind:"partner",status:"attended",paid_amount:null}]}];
 for(const audience of ["self","partner","together","all"])assert.equal(summarize(audienceRecords(rows,audience,day),day).theatre,1);
 assert.deepEqual(ticketTotals(audienceRecords(rows,"all",day),day),{amount:10000,missing:1,tickets:2});
 assert.equal(summarize(audienceRecords(rows,"all",day),day).actors[0].count,1);
});
test("cancelled and future tickets excluded and together requires both actually attended",()=>{
 const rows=[{...base,attendees:[{kind:"self",status:"attended",paid_amount:0},{kind:"partner",status:"cancelled",paid_amount:10000}]}];
 assert.equal(audienceRecords(rows,"together",day).length,0);
 assert.equal(summarize(audienceRecords(rows,"partner",day),day).theatre,0);
 assert.deepEqual(ticketTotals(audienceRecords(rows,"all",day),day),{amount:0,missing:0,tickets:1});
 assert.equal(summarize(audienceRecords([{...rows[0],watched_on:"2027-01-01"}],"self",day),day).theatre,0);
});
test("legacy rows remain self only and repeated record IDs never double count",()=>{
 const row={...base,attendance_status:"attended",paid_amount:3000};
 assert.equal(audienceRecords([row],"partner",day).length,0);
 assert.equal(summarize(audienceRecords([row,row],"self",day),day).theatre,1);
});
test("annual firsts ignore earlier watched works and confirmed opening labels are explicit",()=>{
 const rows=[{...base,id:"old",watched_on:"2025-01-01",attendance_status:"attended"},{...base,id:"new",watched_on:day,attendance_status:"attended",occasion:"closing"}];
 const facts=yearbookFacts(rows,day,"2026");assert.equal(facts.works.length,0);assert.equal(facts.actors.length,0);assert.equal(facts.occasions.length,1);assert.equal(facts.milestones.length,0);
});
test("two attendees cannot silently use the same fully specified seat",()=>{
 const self={kind:"self",status:"attended",seat_floor:"１階",seat_row:"A列",seat_number:"5番"},partner={...self,kind:"partner",seat_floor:"1",seat_row:"a",seat_number:"５"};
 assert.throws(()=>validateAttendeeSeats([self,partner]),/座席が同じ/);
 assert.doesNotThrow(()=>validateAttendeeSeats([self,{...partner,seat_number:"6"}]));
 assert.doesNotThrow(()=>validateAttendeeSeats([self,{...partner,status:"cancelled"}]));
});
test("historical-role comparison uses confirmed actual visits and deduplicates performances",()=>{
 const r={...base,attendance_status:"attended"};
 assert.equal(castHistoryFor([r,r],r.work_title,"役","俳 優",day).length,1);
 assert.equal(castHistoryFor([{...r,attendance_status:"planned"}],r.work_title,"役","俳優",day).length,0);
 assert.equal(castHistoryFor([{...r,casts:[{actor_name:"俳優",role_name:"役",confirmation:"candidate"}]}],r.work_title,"役","俳優",day).length,0);
 assert.equal(castHistoryFor([r],r.work_title,"違う役","俳優",day).length,0);
});
test("ticket labels preserve independently entered blocks and alphabetic rows",()=>{
 assert.equal(seatLabel({seat_floor:"1",seat_block:"中央",seat_row:"A",seat_number:"15",seat_class:"S1"}),"1階中央ブロックA列15番・S1席");
});
