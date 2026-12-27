import type {ResumeRecord} from "../theater-resume/model.ts";
import {nameKey,venueKey,attendeesOf} from "../theater-resume/model.ts";
export type SeatPoint=[number,number];
export type OfficialSeat={floor:string;row:string;number:string;block:string;points:SeatPoint[];path?:string;kind?:"seat"|"standing"};
export type SeatLayout={id:string;theater:string;work:string;aliases:string[];label:string;sourceUrl:string;sourcePage:string;sha256:string;checkedAt:string;viewBox:number[];validFrom?:string|null;validTo?:string|null;unavailableSeats?:OfficialSeat[];backgroundUrl?:string;labelFontSize?:number;rowLabels?:{floor:string;row:string;x:number;y:number}[];seats:OfficialSeat[]};
export function seatPart(value:string|null|undefined,kind:"floor"|"row"|"number"){
 let s=(value||"").normalize("NFKC").replace(/[\s　]/gu,"").toUpperCase();
 if(kind==="floor")s=s.replace(/階$/u,"");if(kind==="row")s=s.replace(/列$/u,"");if(kind==="number")s=s.replace(/番$/u,"");
 return s;
}
export function parseSeatSearch(value:string,currentFloor:string){
 const parts=value.normalize("NFKC").trim().toUpperCase().match(/^(?:([1-9])階)?\s*([A-Z0-9]+)列\s*(\d+)番?$/u);
 return parts?{floor:parts[1]||currentFloor,row:parts[2],number:parts[3]}:null;
}
export function seatKey(floor:string,row:string,number:string){return [seatPart(floor,"floor"),seatPart(row,"row"),seatPart(number,"number")].join(":");}
export function matchesTheater(layout:SeatLayout,theater:string|null|undefined){return [layout.theater,...layout.aliases].some(t=>venueKey(t)===venueKey(theater||""));}
export function matchesPerformance(layout:SeatLayout,work:string,theater:string|null|undefined){return matchesTheater(layout,theater)&&nameKey(layout.work)===nameKey(work);}
export function seatVisits(layout:SeatLayout,rows:(ResumeRecord&{seat_layout_id?:string|null})[],today:string){
 const valid=new Set(layout.seats.map(s=>seatKey(s.floor,s.row,s.number)));
 const visits=new Map<string,ResumeRecord[]>();let unmatched=0,unassigned=0;
 for(const original of rows)for(const person of attendeesOf(original)){
  const record={...original,...person,attendance_status:person.status,attendees:[person]};
  if(!matchesPerformance(layout,record.work_title,record.theater)||record.attendance_status!=="attended"||record.watched_on>today)continue;
  if(record.seat_layout_id!==layout.id){unassigned++;continue;}
  const key=seatKey(record.seat_floor||"",record.seat_row||"",record.seat_number||"");
  if(!valid.has(key)){unmatched++;continue;}
  const prev=visits.get(key)||[];if(!prev.some(r=>r.id===record.id))visits.set(key,[...prev,record]);
 }
 return {visits,unmatched,unassigned};
}
