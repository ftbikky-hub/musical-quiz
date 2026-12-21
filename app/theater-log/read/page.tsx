import {listResume,resumeCandidates,resumeStore,journalPartnerName} from "@/lib/theater-resume/store";
import {tokyoDay} from "@/lib/weekly-cast/model";
import {OcrReader} from "@/components/theater-log/OcrReader";
import {notFound} from "next/navigation";
export const dynamic="force-dynamic";
export default async function Page({searchParams}:{searchParams:Promise<{log?:string}>}){
 const session=await resumeStore(),rows=await listResume(),params=await searchParams;
 if(params.log&&!rows.some(r=>r.id===params.log))notFound();
 const partnerName=await journalPartnerName();
 const candidates=await resumeCandidates(rows,tokyoDay());
 const [works,roles]=await Promise.all([session.db.from("shiki_works").select("title"),session.db.from("cast_roles").select("role_name").limit(1000)]);
 return <main className="max-w-3xl mx-auto p-5"><OcrReader partnerName={partnerName} rows={rows} candidates={candidates} initialLog={params.log} works={works.data?.map(w=>w.title)||[]} roles={roles.data?.map(r=>r.role_name)||[]}/></main>;
}
