import {requireJournalMember} from "@/lib/journal-members";
import {listResume,resumeCandidates,enrichResumeCast,journalPartnerName} from "@/lib/theater-resume/store";
import {tokyoDay,shift} from "@/lib/weekly-cast/model";
import {ResumeDashboard} from "@/components/theater-log/ResumeDashboard";
export const dynamic="force-dynamic";export const maxDuration=240;
export default async function Page({searchParams}:{searchParams:Promise<{tab?:string;castUpdate?:string}>}){
 const params=await searchParams,initialTab=params.tab;
 const member=await requireJournalMember(),partnerName=await journalPartnerName();let rows=await listResume();const today=tokyoDay();let warning=params.castUpdate==="pending"?"取り込みは完了しました。一部キャストの照合は未完了のため、記録の詳細から再照合できます。":"";
 const recent=rows.filter(r=>r.watched_on>=shift(today,-14)&&r.category==="劇団四季").slice(0,20);
 for(let n=0;n<recent.length;n+=5){const results=await Promise.allSettled(recent.slice(n,n+5).map(row=>enrichResumeCast(row)));if(results.some(r=>r.status==="rejected"))warning="一部キャストの自動照合は未完了です。登録済みの記録は保持しています。";}

 rows=await listResume();
 const candidates=await resumeCandidates(rows,today);
 return <ResumeDashboard key={initialTab||"home"} partnerName={partnerName} rows={rows} candidates={candidates} today={today} name={member.display_name} warning={warning} initialTab={initialTab}/>;
}