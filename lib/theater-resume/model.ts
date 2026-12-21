import type { CurrentSheet, Entry } from "../weekly-cast/model.ts";

export const categories = ["劇団四季", "東宝", "ホリプロ", "2.5次元", "その他"] as const;
export const kinds = ["musical", "concert", "play", "other"] as const;
export const statuses = ["planned", "attended", "resale", "cancelled", "lost", "deadline"] as const;
export type ResumeStatus = typeof statuses[number];
export type ResumeKind = typeof kinds[number];
export type Session = "matinee" | "soiree" | "other" | null;
export type ResumeRecord = {
  catalog_work_id?:string|null;catalog_theater_id?:string|null;source_refs?:{source_kind:string;source_id:string}[];
  id: string; watched_on: string; performance_slot: Session; work_title: string;
  theater: string | null; start_time?: string | null; category?: string;
  event_kind?: ResumeKind; attendance_status?: ResumeStatus;
  paid_amount?: number | null; reference_amount?: number | null;
  occasion?:"opening"|"closing"|"both"|null;
  attendees?: Attendance[];
  seat_layout_id?:string|null;
  seat_floor?: string | null; seat_row?: string | null; seat_number?: string | null; seat_class?: string | null;
  source_activity_id?: string | null; source_plan_id?: string | null;
  casts?: {actor_name: string; role_name: string | null; confirmation?: string}[];
};
export type PersonKind="self"|"partner";
export type Audience="self"|"partner"|"together"|"all";
export type Attendance={person_id?:string;kind:PersonKind;display_name?:string;active?:boolean;status:ResumeStatus;paid_amount?:number|null;seat_floor?:string|null;seat_block?:string|null;seat_row?:string|null;seat_number?:string|null;seat_class?:string|null;seat_layout_id?:string|null;legacy_seat?:string|null};
export function attendeesOf(r:ResumeRecord):Attendance[]{
 return r.attendees?.length?r.attendees.filter(a=>a.active!==false):[{kind:"self",status:r.attendance_status||"planned",paid_amount:r.paid_amount,seat_floor:r.seat_floor,seat_row:r.seat_row,seat_number:r.seat_number,seat_class:r.seat_class,seat_layout_id:r.seat_layout_id}];
}
export function audienceRecords(records:ResumeRecord[],audience:Audience,today:string){
 return records.flatMap(r=>{
  const people=attendeesOf(r);
  const chosen=audience==="all"?people:audience==="together"?(people.some(p=>p.kind==="self"&&p.status==="attended")&&people.some(p=>p.kind==="partner"&&p.status==="attended")?people:[]):people.filter(p=>p.kind===audience);
  if(!chosen.length)return [];
  const actual=chosen.filter(p=>p.status==="attended"&&r.watched_on<=today);
  return [{...r,attendance_status:actual.length?"attended" as const:chosen.some(p=>p.status==="planned")?"planned" as const:chosen[0].status,
   paid_amount:actual.length&&actual.every(p=>p.paid_amount!=null)?actual.reduce((sum,p)=>sum+p.paid_amount!,0):null,
   attendees:chosen}];
 });
}
export function ticketTotals(records:ResumeRecord[],today:string){
 const tickets=[...new Map(records.map(r=>[r.id,r])).values()].filter(r=>r.watched_on<=today).flatMap(attendeesOf).filter(p=>p.status==="attended");
 return {amount:tickets.reduce((n,p)=>n+(p.paid_amount??0),0),missing:tickets.filter(p=>p.paid_amount==null).length,tickets:tickets.length};
}
export function nameKey(value: string) {
  return value.normalize("NFKC").replace(/[\s　]/gu, "").toLocaleLowerCase("ja");
}
// Verified location annotations from the official cast pages, not a general parentheses stripper.
export function venueKey(value:string){
 const key=nameKey(value);
 const aliases:Record<string,string>={
  [nameKey("ＪＲ東日本四季劇場［春］（浜松町・竹芝）")]:nameKey("JR東日本四季劇場［春］"),
  [nameKey("ＪＲ東日本四季劇場［秋］（浜松町・竹芝）")]:nameKey("JR東日本四季劇場［秋］"),
  [nameKey("自由劇場（浜松町・竹芝）")]:nameKey("自由劇場"),
  [nameKey("電通四季劇場［海］（汐留）")]:nameKey("電通四季劇場［海］"),
  [nameKey("MTG名古屋四季劇場［熱田］")]:nameKey("MTG名古屋四季劇場"),
 };
 return aliases[key]||key;
}
export function validDay(value: string) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const date = new Date(value + "T00:00:00Z");
  return Number.isFinite(date.getTime()) && date.toISOString().slice(0,10) === value;
}
export function normalizeTime(value: string | null | undefined) {
  if (!value) return null;
  const match = value.match(/^(\d{2}):(\d{2})(?::(\d{2}))?$/u);
  if (!match || +match[1]>23 || +match[2]>59 || (match[3] && +match[3]>59)) throw new Error("開演時刻を確認してください");
  return match[1]+":"+match[2];
}
export function seatLabel(seat: Pick<ResumeRecord,"seat_floor"|"seat_row"|"seat_number"|"seat_class"> & {seat_block?:string|null}) {
  const part = (value: string | null | undefined, suffix: string) => {
    const text = value?.normalize("NFKC").trim() || "";
    return text ? text.endsWith(suffix) ? text : text+suffix : "";
  };
  return [part(seat.seat_floor,"階")+part(seat.seat_block,"ブロック")+part(seat.seat_row,"列")+part(seat.seat_number,"番"),
    part(seat.seat_class,"席")].filter(Boolean).join("・");
}
export function eventKey(record: Pick<ResumeRecord,"watched_on"|"work_title"|"theater"|"start_time"|"performance_slot">) {
  const time = normalizeTime(record.start_time);
  const session = record.performance_slot && record.performance_slot !== "other" ? record.performance_slot : null;
  // Unknown session/time must never be silently equated with either matinee or soiree.
  return [record.watched_on,nameKey(record.work_title),nameKey(record.theater || ""),time || session || "unknown"].join("|");
}
export function duplicateCandidate(a: ResumeRecord, b: ResumeRecord) {
  const sameWork=a.catalog_work_id&&b.catalog_work_id?a.catalog_work_id===b.catalog_work_id:nameKey(a.work_title)===nameKey(b.work_title);
  const sameTheater=a.catalog_theater_id&&b.catalog_theater_id?a.catalog_theater_id===b.catalog_theater_id:venueKey(a.theater||"")===venueKey(b.theater||"");
  if (a.watched_on !== b.watched_on || !sameWork || !sameTheater) return "different";
  const at = normalizeTime(a.start_time), bt = normalizeTime(b.start_time);
  if (at && bt) return at === bt ? "same" : "different";
  const as = a.performance_slot && a.performance_slot !== "other" ? a.performance_slot : null;
  const bs = b.performance_slot && b.performance_slot !== "other" ? b.performance_slot : null;
  if (as && bs) return as === bs ? "same" : "different";
  return "review";
}
export function contributes(record: ResumeRecord, today: string) {
  return record.attendance_status === "attended" && record.watched_on <= today;
}
export function summarize(records: ResumeRecord[], today: string) {
  const distinct = new Map(records.map(record => [record.id, record]));
  const attended = [...distinct.values()].filter(record => contributes(record,today));
  const by = (key: (r: ResumeRecord) => string,labelFor?: (r:ResumeRecord)=>string) => {
    const counts = new Map<string,number>(),labels=new Map<string,string>();
    attended.forEach(r => {const k=key(r);counts.set(k,(counts.get(k)||0)+1);labels.set(k,labelFor?labelFor(r):k);});
    return [...counts].map(([key,count])=>({label:labels.get(key)||key,count})).sort((a,b)=>b.count-a.count||a.label.localeCompare(b.label,"ja"));
  };
  
  const actors = new Map<string,{name:string;logs:Set<string>;roles:Map<string,Set<string>>}>();
  attended.forEach(r=>r.casts?.forEach(c=>{
    if (c.confirmation !== "confirmed" || !c.actor_name || /^(未定|未確認)$/u.test(c.actor_name)) return;
    const key=nameKey(c.actor_name);
    const current=actors.get(key)||{name:c.actor_name,logs:new Set<string>(),roles:new Map<string,Set<string>>()};
    current.logs.add(r.id);
    const roleKey=[r.work_title,c.role_name||""].join("／");
    const role=current.roles.get(roleKey)||new Set<string>();role.add(r.id);current.roles.set(roleKey,role);
    actors.set(key,current);
  }));
  return {
    theatre:attended.filter(r=>r.event_kind!=="concert").length,
    annual:attended.filter(r=>r.event_kind!=="concert"&&r.watched_on.startsWith(today.slice(0,4))).length,
    concerts:attended.filter(r=>r.event_kind==="concert").length,
    paidTotal:ticketTotals(attended,today).amount,unknownAmounts:ticketTotals(attended,today).missing,
    moneyGroups:["year","month","work","category"].map(group=>{
      const sums=new Map<string,{amount:number;missing:number}>();
      attended.forEach(r=>{const label=group==="year"?r.watched_on.slice(0,4):group==="month"?r.watched_on.slice(0,7):group==="work"?r.work_title:r.category||"未登録";
        const item=sums.get(label)||{amount:0,missing:0};const tickets=ticketTotals([r],today);item.missing+=tickets.missing;item.amount+=tickets.amount;sums.set(label,item);});
      return {group,rows:[...sums].map(([label,v])=>({label,...v})).sort((a,b)=>a.label.localeCompare(b.label,"ja"))};
    }),
    years:by(r=>r.watched_on.slice(0,4)),months:by(r=>r.watched_on.slice(0,7)),
    works:by(r=>r.catalog_work_id||nameKey(r.work_title),r=>r.work_title),theaters:by(r=>r.catalog_theater_id||venueKey(r.theater||"未登録"),r=>r.theater||"未登録"),categories:by(r=>r.category||"未登録"),
    actors:[...actors.values()].map(a=>({name:a.name,count:a.logs.size,logIds:[...a.logs],first:attended.filter(r=>a.logs.has(r.id)).map(r=>r.watched_on).sort()[0],last:attended.filter(r=>a.logs.has(r.id)).map(r=>r.watched_on).sort().at(-1),roles:[...a.roles].map(([label,ids])=>({label,count:ids.size}))}))
      .sort((a,b)=>b.count-a.count||a.name.localeCompare(b.name,"ja")),
  };
}
export type ResolvedCast = {
  category: string; role: string; actors: string[]; source: "actual"|"weekly";
  confirmation: "confirmed"|"planned"|"candidate"|"unconfirmed"; reason: string;
};
function unknown(entry: Entry) {
  return !entry.actor || /^(未定|未確認)$/u.test(entry.actor.normalize("NFKC").trim());
}
export function castForPerformance(sheet: CurrentSheet, record: ResumeRecord): ResolvedCast[] {
  if (nameKey(sheet.work)!==nameKey(record.work_title) || !sheet.theater || !record.theater ||
      venueKey(sheet.theater)!==venueKey(record.theater) ||
      record.watched_on<sheet.starts || record.watched_on>sheet.ends) return [];
  const session = record.performance_slot==="matinee" ? "昼" : record.performance_slot==="soiree" ? "夜" : null;
  const groups = new Map<string,Entry[]>();
  sheet.entries.forEach(e=>{const k=e.category+"|"+e.role;groups.set(k,[...(groups.get(k)||[]),e]);});
  return [...groups.values()].map(entries=>{
    let ambiguous=false;
    const matching=entries.filter(e=>{
      if (!e.slots.length) {
        // Non-empty, unparsed official labels are not an all-week assignment.
        if (e.raw.trim()) { ambiguous=true; return false; }
        return true;
      }
      return e.slots.some(slot=>{
        if (slot.date!==record.watched_on) return false;
        if (slot.session && !session) {ambiguous=true;return false;}
        return !slot.session || slot.session===session;
      });
    });
    const first=entries[0];
    const ensemble=/アンサンブル|クワイヤ|出演者/u.test(first.category) && !first.role;
    const actors=[...new Map(matching.filter(e=>!unknown(e)).map(e=>[nameKey(e.actor),e.actor])).values()];
    const pending=matching.some(unknown);
    const certain= !ambiguous && !pending && actors.length>0 && (ensemble || actors.length===1);
    const source=sheet.kind;
    return {category:first.category,role:first.role,actors,
      source,confirmation:!certain ? (actors.length ? "candidate":"unconfirmed") :
        source==="actual" && record.attendance_status==="attended" ? "confirmed":"planned",
      reason:pending?"公式に未定の掲載があります":ambiguous?"公演回または日付表記を特定できません":
        !certain?"出演者を一意に確定できません":source==="weekly"?"週間の出演予定です":"公式の前日実績です",
    } as ResolvedCast;
  });
}

export function money(value: unknown): number | null {
  if (value === null || value === undefined || value === "") return null;
  const n=typeof value==="number" ? value : Number(String(value).normalize("NFKC").replaceAll(",","").replace(/[¥￥円\s]/gu,""));
  if (!Number.isSafeInteger(n) || n<0 || n>10000000) throw new Error("金額は0以上の整数で入力してください");
  return n;
}
export type ActivitySource = {id:string;kind:string;date:string;time:string|null;title:string;venue:string;source_plan_id:string|null};
export type PlanSource = {id:string;kind:string;status:string;date:string;time:string|null;title:string;venue:string};
export function migrationCandidates(activities:ActivitySource[],plans:PlanSource[],records:ResumeRecord[],today:string) {
  const activityIds=new Set(records.flatMap(r=>[r.source_activity_id,...(r.source_refs||[]).filter(s=>s.source_kind==="activity").map(s=>s.source_id)]).filter(Boolean));
  const planIds=new Set(records.flatMap(r=>[r.source_plan_id,...(r.source_refs||[]).filter(s=>s.source_kind==="plan").map(s=>s.source_id)]).filter(Boolean));
  const sources=activities.filter(a=>["theatre","concert"].includes(a.kind));
  const representedPlans=new Set(sources.map(a=>a.source_plan_id).filter(Boolean));
  return [
    ...sources.filter(a=>!activityIds.has(a.id)&&(!a.source_plan_id||!planIds.has(a.source_plan_id))).map(a=>({
      source:"activity" as const,sourceId:a.id,sourcePlanId:a.source_plan_id,
      date:a.date,time:normalizeTime(a.time),title:a.title,venue:a.venue,kind:a.kind,
      suggestedStatus:(a.date<=today?"attended":"planned") as ResumeStatus,
    })),
    ...plans.filter(p=>["theatre","concert"].includes(p.kind)&&!planIds.has(p.id)&&!representedPlans.has(p.id)).map(p=>({
      source:"plan" as const,sourceId:p.id,sourcePlanId:p.id,
      date:p.date,time:normalizeTime(p.time),title:p.title,venue:p.venue,kind:p.kind,
      // Calendar's done/past never means the owner actually attended.
      suggestedStatus:(p.status==="cancelled"?"cancelled":p.status==="not_selected"?"lost":"planned") as ResumeStatus,
    })),
  ].sort((a,b)=>b.date.localeCompare(a.date)||(b.time||"").localeCompare(a.time||""));
}

export function yearbookFacts(records:ResumeRecord[],today:string,year:string){
 const attended=[...new Map(records.map(r=>[r.id,r])).values()].filter(r=>contributes(r,today)).sort((a,b)=>(a.watched_on+(a.start_time||"")+a.id).localeCompare(b.watched_on+(b.start_time||"")+b.id));
 const first=(key:(r:ResumeRecord)=>string)=>{const seen=new Set<string>();return attended.flatMap(r=>{const name=key(r),k=nameKey(name);if(!k||seen.has(k))return [];seen.add(k);return r.watched_on.startsWith(year)?[{name,date:r.watched_on,logId:r.id}]:[]})};
 const actorFirst=new Map<string,{name:string;date:string;logId:string}>();
 attended.forEach(r=>r.casts?.filter(c=>c.confirmation==="confirmed").forEach(c=>{const key=nameKey(c.actor_name);if(key&&!actorFirst.has(key))actorFirst.set(key,{name:c.actor_name,date:r.watched_on,logId:r.id})}));
 const theatre=attended.filter(r=>r.event_kind!=="concert");
 return {works:first(r=>r.work_title),theaters:first(r=>r.theater||""),actors:[...actorFirst.values()].filter(a=>a.date.startsWith(year)),
 milestones:[1,10,25,50,100,200,500,1000].flatMap(n=>{const r=theatre[n-1];return r?.watched_on.startsWith(year)?[{count:n,date:r.watched_on,logId:r.id,title:r.work_title}]:[]}),
 occasions:attended.filter(r=>r.watched_on.startsWith(year)&&r.occasion)};
}

export function validateAttendeeSeats(people:Attendance[]){
 const tickets=people.filter(p=>["planned","attended"].includes(p.status));
 const key=(p:Attendance)=>[p.seat_floor,p.seat_row,p.seat_number,p.seat_block].map(v=>(v||"").normalize("NFKC").replace(/[階列番\\s]/gu,"").toUpperCase()).join("|");
 if(tickets.length===2&&tickets.every(p=>p.seat_floor&&p.seat_row&&p.seat_number)&&key(tickets[0])===key(tickets[1]))throw new Error("二人の座席が同じです。各チケットの座席を確認してください。");
}

export function castHistoryFor(records:ResumeRecord[],work:string,role:string,actor:string,today:string){
 return [...new Map(records.map(r=>[r.id,r])).values()].filter(r=>contributes(r,today)&&nameKey(r.work_title)===nameKey(work)&&r.casts?.some(c=>c.confirmation==="confirmed"&&nameKey(c.role_name||"")===nameKey(role)&&nameKey(c.actor_name)===nameKey(actor))).sort((a,b)=>b.watched_on.localeCompare(a.watched_on));
}
