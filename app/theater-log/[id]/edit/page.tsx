import Link from "next/link";
import {notFound} from "next/navigation";
import {listResume,journalPartnerName} from "@/lib/theater-resume/store";
import {ResumeForm} from "@/components/theater-log/ResumeForm";
export default async function Page({params}:{params:Promise<{id:string}>}){
 const id=(await params).id,row=(await listResume()).find(r=>r.id===id);
 if(!row)notFound();
 const partnerName=await journalPartnerName();
 return <main className="max-w-2xl mx-auto w-full p-5 space-y-5"><Link href={"/theater-log/"+id}>← 記録へ</Link><h1 className="text-2xl font-semibold">観劇履歴を編集</h1><ResumeForm initial={row} partnerName={partnerName}/></main>;
}