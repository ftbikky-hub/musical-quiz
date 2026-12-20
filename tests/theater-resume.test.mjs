import {test} from "node:test";
import assert from "node:assert/strict";
import {seatLabel,duplicateCandidate,summarize,castForPerformance,migrationCandidates,money,validDay} from "../lib/theater-resume/model.ts";
const base={id:"a",watched_on:"2026-12-17",performance_slot:"matinee",start_time:"13:30",work_title:"アナと雪の女王",theater:"春",event_kind:"musical",attendance_status:"attended"};
function sheet(entries,overrides={}) {return {kind:"weekly",starts:"2026-12-14",ends:"2026-12-20",work:base.work_title,theater:"春",entries,...overrides}}
function entry(actor,slots=[],raw="",role="アナ",category="主要キャスト"){return {actor,slots,raw,role,category}}
test("seat labels support alphabet rows, zero prices and unknown money",()=>{
 assert.equal(seatLabel({seat_floor:"1",seat_row:"3",seat_number:"65",seat_class:"S1"}),"1階3列65番・S1席");
 assert.equal(seatLabel({seat_floor:"2階",seat_row:"A",seat_number:"2",seat_class:"A席"}),"2階A列2番・A席");
 assert.equal(seatLabel({}),"");
 assert.equal(money("１２，５００円"),12500);assert.equal(money("0"),0);assert.equal(money(""),null);
 for(const value of [-1,"abc",1.5,Infinity])assert.throws(()=>money(value));
 assert.equal(validDay("2026-02-30"),false);assert.equal(validDay("2028-02-29"),true);
});
test("matinee and soiree remain separate and unknown sessions require review",()=>{
 assert.equal(duplicateCandidate(base,{...base,id:"b",start_time:"18:00",performance_slot:"soiree"}),"different");
 assert.equal(duplicateCandidate(base,{...base,id:"b",start_time:null,performance_slot:null}),"review");
 assert.equal(duplicateCandidate(base,{...base,id:"b",start_time:null}),"same");
 assert.equal(duplicateCandidate(base,{...base,id:"b",theater:"秋"}),"different");
});
test("stats exclude cancelled, lost, resale, future attendance and unconfirmed casts",()=>{
 const actor={actor_name:"飯田 達郎",role_name:"一",confirmation:"confirmed"};
 const rows=[{...base,paid_amount:10000,casts:[actor,{...actor,actor_name:"飯田達郎"}]},
  {...base,id:"b",event_kind:"concert",paid_amount:null},
  ...["planned","cancelled","lost","resale","deadline"].map((attendance_status,i)=>({...base,id:"x"+i,attendance_status,paid_amount:99999})),
  {...base,id:"future",watched_on:"2027-01-01",casts:[actor]},
  {...base,id:"c",paid_amount:0,reference_amount:15000,casts:[{...actor,confirmation:"candidate"}]}];
 const s=summarize([...rows,rows[0]],"2026-12-20");
 assert.equal(s.theatre,2);assert.equal(s.annual,2);assert.equal(s.concerts,1);
 assert.equal(s.paidTotal,10000);assert.equal(s.unknownAmounts,1);
 assert.equal(s.actors.length,1);assert.equal(s.actors[0].count,1);assert.deepEqual(s.actors[0].logIds,["a"]);
});
test("dated pending cast blocks only its dates and weekly casts never become actual attendance",()=>{
 const data=sheet([entry("町島智子",[{date:"2026-12-16",session:null}],"16日"),
  entry("荒巻くるみ",[{date:"2026-12-17",session:null}],"17日"),
  entry("",[18,19,20].map(n=>({date:"2026-12-"+n,session:null})),"未定（18日〜20日）")]);
 const a=castForPerformance(data,base)[0];
 assert.deepEqual(a.actors,["荒巻くるみ"]);assert.equal(a.confirmation,"planned");
 const b=castForPerformance(data,{...base,watched_on:"2026-12-18"})[0];
 assert.deepEqual(b.actors,[]);assert.equal(b.confirmation,"unconfirmed");
});
test("actual cast requires exact venue/date/session and one unambiguous principal actor",()=>{
 const data=sheet([entry("昼役",[{date:"2026-12-17",session:"昼"}],"昼"),entry("夜役",[{date:"2026-12-17",session:"夜"}],"夜")],
   {kind:"actual",starts:"2026-12-17",ends:"2026-12-17"});
 assert.equal(castForPerformance(data,base)[0].confirmation,"confirmed");
 assert.deepEqual(castForPerformance(data,{...base,performance_slot:"soiree"})[0].actors,["夜役"]);
 assert.equal(castForPerformance(data,{...base,performance_slot:null})[0].confirmation,"unconfirmed");
 assert.equal(castForPerformance(data,{...base,theater:"秋"}).length,0);
 assert.equal(castForPerformance(data,{...base,watched_on:"2026-12-18"}).length,0);
 assert.equal(castForPerformance(data,{...base,attendance_status:"planned"})[0].confirmation,"planned");
 const conflict=sheet([entry("甲"),entry("乙")],{kind:"actual"});
 assert.equal(castForPerformance(conflict,base)[0].confirmation,"candidate");
 const unparsed=sheet([entry("甲"),entry("乙",[],"特別公演のみ")],{kind:"actual"});
 assert.equal(castForPerformance(unparsed,base)[0].confirmation,"candidate");
});
test("ensembles allow multiple actual members without treating principal ambiguity as certainty",()=>{
 const data=sheet([entry("甲",[],"","","男性アンサンブル"),entry("乙",[],"","","男性アンサンブル")],{kind:"actual"});
 assert.equal(castForPerformance(data,base)[0].confirmation,"confirmed");
 assert.deepEqual(castForPerformance(data,base)[0].actors,["甲","乙"]);
});
test("activity/plan links suppress reimport and preserve past plans as unconfirmed attendance",()=>{
 const activities=[{id:"act1",kind:"theatre",date:base.watched_on,time:"13:30",title:"作品",venue:"劇場",source_plan_id:"plan1"},
  {id:"act2",kind:"concert",date:base.watched_on,time:null,title:"演奏",venue:"会場",source_plan_id:null},
  {id:"movie",kind:"movie",date:base.watched_on,time:null,title:"映画",venue:"映画館",source_plan_id:null}];
 const plans=[{id:"plan1",kind:"theatre",status:"done",date:base.watched_on,time:"13:30",title:"作品",venue:"劇場"},
  {id:"past",kind:"theatre",status:"done",date:"2026-01-01",time:null,title:"過去予定",venue:"劇場"},
  {id:"lost",kind:"concert",status:"not_selected",date:"2026-01-01",time:null,title:"落選",venue:"会場"}];
 const result=migrationCandidates(activities,plans,[],"2026-12-20");
 assert.equal(result.length,4);
 assert.equal(result.find(r=>r.sourceId==="past").suggestedStatus,"planned");
 assert.equal(result.find(r=>r.sourceId==="lost").suggestedStatus,"lost");
 assert.equal(result.find(r=>r.sourceId==="act1").sourcePlanId,"plan1");
 const linked=[{...base,source_activity_id:"act1",source_plan_id:"plan1"}];
 assert.ok(!migrationCandidates(activities,plans,linked,"2026-12-20").some(r=>r.sourceId==="act1"||r.sourceId==="plan1"));
});
