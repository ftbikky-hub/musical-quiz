import {nameKey,venueKey,validDay,normalizeTime,money,type ResumeRecord} from "./model.ts";
export type TicketReading={fields:Partial<ResumeRecord>;faceAmount:number|null;issues:string[]};
export type CastReading={role_name:string;actor_name:string;category:string;note:string;pending:boolean};
export function pendingActor(value:string){
 return /^(?:未定|未発表|未確認|調整中|TBA|TBD|[-—―ー])(?:$|[\s(（])/iu.test(value.normalize("NFKC").trim());
}
function oneKnown(text:string,values:string[],key=(value:string)=>nameKey(value)){
 const hits=[...new Map(values.filter(v=>v&&nameKey(text).includes(nameKey(v))).map(v=>[key(v),v])).values()];
 return hits.length===1?hits[0]:null;
}
export function readTicket(raw:string,knownWorks:string[]=[],knownVenues:string[]=[]):TicketReading{
 const text=raw.normalize("NFKC").replace(/\r/gu,"").replace(/(\d{1,2})時\s*(\d{2})分?/gu,"$1:$2"),fields:Partial<ResumeRecord>={},issues:string[]=[];
 const work=oneKnown(text,knownWorks),venue=oneKnown(text,knownVenues,venueKey);
 if(work)fields.work_title=work;
 else{
  const label=text.match(/(?:作品名|公演名)\s*[:：]\s*([^\n]+)/u);
  const quotes=[...text.matchAll(/[『「]([^』」\n]{2,100})[』」]/gu)].map(m=>m[1]).filter(v=>!/四季の会|注意|チケット/u.test(v));
  if(label)fields.work_title=label[1].trim();else if(quotes.length===1)fields.work_title=quotes[0].trim();
 }
 if(venue)fields.theater=venue;
 else{
  const label=text.match(/(?:会場|劇場名)\s*[:：]\s*([^\n]+)/u);
  const lines=text.split("\n").map(l=>l.trim()).filter(l=>/(?:劇場|シアター|ホール)/u.test(l)&&!/(?:お問い合わせ|問合せ|発行|発売)/u.test(l));
  if(label)fields.theater=label[1].trim();else if(lines.length===1)fields.theater=lines[0];
 }
 const dates=[...text.matchAll(/((?:19|20)\d{2})\s*(?:年|[\/.\-])\s*(\d{1,2})\s*(?:月|[\/.\-])\s*(\d{1,2})\s*日?/gu)].map(m=>m[1]+"-"+m[2].padStart(2,"0")+"-"+m[3].padStart(2,"0")).filter(validDay);
 const uniqueDates=[...new Set(dates)];
 if(uniqueDates.length===1)fields.watched_on=uniqueDates[0];else if(uniqueDates.length>1)issues.push("複数の日付があります。公演日を確認してください。");
 const times=[...text.matchAll(/(?:^|[^\d])(\d{1,2})\s*[:：]\s*(\d{2})(?!\d)/gu)].flatMap(m=>{try{return [normalizeTime(m[1].padStart(2,"0")+":"+m[2])!]}catch{return []}});
 const uniqueTimes=[...new Set(times)];
 const labeled=text.match(/(\d{1,2})\s*[:：]\s*(\d{2})\s*(?:開演|START)|(?:開演|START)\s*[:：]?\s*(\d{1,2})\s*[:：]\s*(\d{2})/iu);
 if(labeled){try{fields.start_time=normalizeTime((labeled[1]||labeled[3]).padStart(2,"0")+":"+(labeled[2]||labeled[4]))}catch{}}
 else if(uniqueTimes.length===1)fields.start_time=uniqueTimes[0];
 else if(uniqueTimes.length>1)issues.push("開場・開演など複数の時刻があります。開演時刻を確認してください。");
 if(/マチネ|昼公演/u.test(text)&&!/ソワレ|夜公演/u.test(text))fields.performance_slot="matinee";
 if(/ソワレ|夜公演/u.test(text)&&!/マチネ|昼公演/u.test(text))fields.performance_slot="soiree";
 const floor=text.match(/(?:座席\s*[:：]?\s*)?([1-9]\d?|B[1-9])\s*階/iu);
 const row=text.match(/(?:座席\s*[:：]?\s*)?([A-Z]{1,3}|\d{1,3})\s*列/iu),number=text.match(/(?:座席番号\s*[:：]?\s*)?(\d{1,4})\s*番/u);
 const cls=text.match(/(?:席種\s*[:：]?\s*)([A-Z]+[1-9]?)(?:席)?/iu)||text.match(/\b([SABC][1-9]?)\s*席/u);
 if(floor)fields.seat_floor=floor[1].toUpperCase();if(row)fields.seat_row=row[1].toUpperCase();if(number)fields.seat_number=number[1];if(cls)fields.seat_class=cls[1].toUpperCase();
 const prices=[...text.matchAll(/(?:[¥￥]\s*[\d, ]+|[\d, ]+\s*円)/gu)].flatMap(m=>{
  const value=m[0].replace(/[¥￥円\s]/gu,"");
  if(!/^(?:\d{1,8}|\d{1,3}(?:,\d{3})+)$/u.test(value))return [];
  try{return [money(value)!]}catch{return []}
 });
 const uniquePrices=[...new Set(prices)];const faceAmount=uniquePrices.length===1?uniquePrices[0]:null;
 if(uniquePrices.length>1)issues.push("複数の金額があります。券面金額と実際の支払額を確認してください。");
 if(/劇団四季/u.test(text))fields.category="劇団四季";
 if(/コンサート|CONCERT/iu.test(text))fields.event_kind="concert";else if(/ミュージカル|MUSICAL/iu.test(text))fields.event_kind="musical";
 fields.attendance_status="planned";
 for(const [key,label] of [["work_title","作品名"],["watched_on","公演日"],["theater","劇場名"]] as const)if(!fields[key])issues.push(label+"を確認・入力してください。");
 return {fields,faceAmount,issues};
}
export function readCastSheet(raw:string,knownRoles:string[]=[]):CastReading[]{
 const roles=new Map(knownRoles.map(r=>[nameKey(r),r])),rows:CastReading[]=[];
 let category="主要キャスト",previousRole="";
 for(const original of raw.normalize("NFKC").split(/\r?\n/u)){
  const line=original.trim();if(!line)continue;
  const heading=line.match(/^[【\[]\s*(.+?)\s*[】\]]$/u);
  if(heading){category=heading[1];previousRole="";continue;}
  if(/^(?:週間|キャスト|出演者|役名\s+|劇団四季|今週|更新|公演日)/u.test(line))continue;
  let role="",actor="";
  const pair=line.match(/^(\S+)\s+(.+)$/u);
  if(/アンサンブル|クワイヤ|コーラス|ダンサー/u.test(category)){role=category;actor=line;}
  else if(pair&&roles.has(nameKey(pair[1]))){role=roles.get(nameKey(pair[1]))!;actor=pair[2];previousRole=role;}
  else if(previousRole&&roles.size&&(!pair||!roles.has(nameKey(pair[1])))){role=previousRole;actor=line;}
  else if(pair){role=pair[1];actor=pair[2];previousRole=role;}
  else if(previousRole){role=previousRole;actor=line;}
  else continue;
  const notes=actor.match(/\s*[(（]([^）)]+)[）)]\s*$/u);
  const note=notes?notes[1]:"";if(notes)actor=actor.slice(0,notes.index).trim();
  if(!actor||actor.length>100||role.length>100)continue;
  rows.push({role_name:role,actor_name:actor,category,note,pending:pendingActor(actor)});
 }
 return rows;
}
export function fillMissingTicket(existing:Record<string,unknown>,reading:Partial<ResumeRecord>){
 const next={...existing};
 for(const [key,value] of Object.entries(reading)){
  if(key==="attendance_status")continue;
  if((next[key]===null||next[key]===undefined||next[key]==="")&&value!==undefined)next[key]=value;
 }
 return next;
}
