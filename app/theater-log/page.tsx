import {requireJournalMember} from "@/lib/journal-members";
import {listResume,resumeCandidates,enrichResumeCast} from "@/lib/theater-resume/store";
import {tokyoDay,shift} from "@/lib/weekly-cast/model";
import {ResumeDashboard} from "@/components/theater-log/ResumeDashboard";
export const dynamic="force-dynamic";export const maxDuration=240;
export default async function Page({searchParams}:{searchParams:Promise<{tab?:string}>}){
 const initialTab=(await searchParams).tab;
 const member=await requireJournalMember();let rows=await listResume();const today=tokyoDay();let warning="";
 for(const row of rows.filter(r=>r.watched_on>=shift(today,-14)&&r.category==="劇団四季").slice(0,20)){
  try{await enrichResumeCast(row)}catch{warning="一部キャストの自動照合は未完了です。登録済みの記録は保持しています。"}
 }
 rows=await listResume();
 const candidates=await resumeCandidates(rows,today);
 return <ResumeDashboard rows={rows} candidates={candidates} today={today} name={member.display_name} warning={warning} initialTab={initialTab}/>;
}