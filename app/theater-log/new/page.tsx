import Link from "next/link";
import {ResumeForm} from "@/components/theater-log/ResumeForm";
export default function Page(){return <main className="max-w-2xl mx-auto w-full p-5 space-y-5"><Link href="/theater-log">← 観劇履歴書</Link><h1 className="text-2xl font-semibold">舞台との出会いを記録する</h1><ResumeForm/></main>}