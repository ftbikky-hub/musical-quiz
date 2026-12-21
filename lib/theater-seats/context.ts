import "server-only";
import {resumeStore,listResume} from "@/lib/theater-resume/store";
import {journalCatalog} from "@/lib/theater-resume/catalog-store";
import {exactCatalog} from "@/lib/theater-resume/catalog";
import {attendeesOf,normalizeTime,type Attendance} from "@/lib/theater-resume/model";
export type SeatContext={target:"log"|"plan";id:string;work:string;theater:string;date:string;time?:string|null;people:Attendance[];warning?:string};
export async function seatContext(target:"log"|"plan",id:string):Promise<SeatContext|null>{
 if(!/^[a-f0-9-]{36}$/iu.test(id))return null;
 if(target==="log"){const row=(await listResume()).find(r=>r.id===id);return row?{target,id,work:row.work_title,theater:row.theater||"",date:row.watched_on,time:row.start_time,people:attendeesOf(row)}:null;}
 const {db,userId}=await resumeStore();const r=await db.from("personal_plans").select("id,title,venue,date,time,kind").eq("id",id).eq("user_id",userId).maybeSingle();
 if(r.error)throw new Error("予定を取得できません");if(!r.data||!["theatre","concert"].includes(r.data.kind))return null;
 const p=r.data,catalog=await journalCatalog(),work=exactCatalog(catalog.entries,"work",p.title),theater=exactCatalog(catalog.entries,"theater",p.venue||"");
 const tickets=await db.from("theater_plan_tickets").select("*").eq("plan_id",id).eq("owner_id",userId);if(tickets.error)throw new Error("予定の座席を取得できません");
 const valid=(tickets.data||[]).filter(t=>t.work_id===work?.id&&t.theater_id===theater?.id&&t.performance_date===p.date&&normalizeTime(t.start_time)===normalizeTime(p.time));
 return {target,id,work:work?.name||p.title,theater:theater?.name||p.venue||"",date:p.date,time:p.time,people:valid.length?valid.map(t=>({kind:t.kind as "self"|"partner",status:"planned" as const,seat_floor:t.seat_floor,seat_row:t.seat_row,seat_number:t.seat_number,seat_block:t.seat_block,seat_layout_id:t.layout_id})):[{kind:"self",status:"planned"}],
 warning:tickets.data?.length&&!valid.length?"予定の日時・作品・劇場が変更されています。以前の座席は保持し、再確認するまで強調表示していません。":undefined};
}
