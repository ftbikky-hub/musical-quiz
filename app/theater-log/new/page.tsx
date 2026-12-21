import Link from "next/link";
import {ResumeForm} from "@/components/theater-log/ResumeForm";
import {journalPartnerName} from "@/lib/theater-resume/store";
export default async function Page(){const partnerName=await journalPartnerName();return <main className="max-w-2xl mx-auto w-full p-5 space-y-5"><Link href="/theater-log">← 観劇履歴書</Link><h1 className="text-2xl font-semibold">舞台との出会いを記録する</h1><ResumeForm partnerName={partnerName}/></main>}