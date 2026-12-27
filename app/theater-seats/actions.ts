"use server";
import {revalidatePath} from "next/cache";
import {resumeStore,listResume} from "@/lib/theater-resume/store";
import {seatContext} from "@/lib/theater-seats/context";
import {seatLayouts} from "@/lib/theater-seats/layouts";
import {matchesPerformance,seatKey} from "@/lib/theater-seats/model";
import {attendeesOf,normalizeTime,validateAttendeeSeats,type Attendance} from "@/lib/theater-resume/model";
export async function saveSeats(form:FormData){
 const {db,userId}=await resumeStore(),target=String(form.get("target")||""),id=String(form.get("id")||""),layoutId=String(form.get("layout")||"");
 if(!["log","plan"].includes(target)||form.get("confirmed")!=="yes")throw new Error("公演と座席図の版を確認してください");
 const context=await seatContext(target as "log"|"plan",id),layout=seatLayouts.find(l=>l.id===layoutId);
 if(!context||!layout||!matchesPerformance(layout,context.work,context.theater)||(layout.validFrom&&context.date<layout.validFrom)||(layout.validTo&&context.date>layout.validTo))throw new Error("この公演に対応する座席図を選んでください");
 const raw=String(form.get("seats")||"");if(raw.length>2000)throw new Error("座席を確認してください");const proposed=JSON.parse(raw) as Attendance[];
 if(!Array.isArray(proposed)||proposed.length<1||proposed.length>2||new Set(proposed.map(p=>p.kind)).size!==proposed.length)throw new Error("観劇者を確認してください");
 const seats=proposed.map(p=>{if(!["self","partner"].includes(p.kind))throw new Error("観劇者を確認してください");const s=layout.seats.find(s=>seatKey(s.floor,s.row,s.number)===seatKey(p.seat_floor||"",p.seat_row||"",p.seat_number||""));if(!s)throw new Error("この版にある座席・立見位置から選択してください");return {kind:p.kind,status:"planned" as const,seat_floor:s.floor,seat_row:s.row,seat_number:s.number,seat_block:s.block,seat_layout_id:layout.id}});
 validateAttendeeSeats(seats);
 const updateLog=async(row:Awaited<ReturnType<typeof listResume>>[number])=>{
  const people=attendeesOf(row);for(const seat of seats){const found=people.find(p=>p.kind===seat.kind);if(found)Object.assign(found,{...seat,status:found.status});else people.push(seat)}
  validateAttendeeSeats(people);
  const result=await db.rpc("save_theater_catalog_visit",{p_user_id:userId,p_doc:{...row,attendees:people,casts:undefined,photos:undefined}});if(result.error)throw new Error("記録の座席を保存できません");
 };
 let message="座席を保存しました";
 if(target==="plan"){
  const result=await db.rpc("save_theater_plan_tickets",{p_owner:userId,p_plan:id,p_layout:layout.id,p_seats:seats});if(result.error)throw new Error("予定の座席を保存できません");
  const linked=(await listResume()).filter(r=>r.source_plan_id===id||r.source_refs?.some(s=>s.source_kind==="plan"&&s.source_id===id));
  for(const row of linked){if(row.watched_on===context.date&&normalizeTime(row.start_time)===normalizeTime(context.time)&&matchesPerformance(layout,row.work_title,row.theater)){try{await updateLog(row)}catch{message="予定の座席は保存しました。履歴書の座席は記録から確認してください"}}else message="予定の座席は保存しました。公演情報が異なる履歴は変更していません";}
 }else{
  const row=(await listResume()).find(r=>r.id===id);if(!row)throw new Error("記録が見つかりません");await updateLog(row);
 }
 revalidatePath("/theater-seats");revalidatePath("/theater-log");revalidatePath("/plans");return {message};
}
