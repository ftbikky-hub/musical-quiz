import Link from "next/link";
import {listResume} from "@/lib/theater-resume/store";
import {supabase} from "@/lib/supabase/client";
import {audienceRecords,contributes,nameKey,castHistoryFor,type Audience} from "@/lib/theater-resume/model";
import {tokyoDay} from "@/lib/weekly-cast/model";
export const dynamic="force-dynamic";
export default async function Page({searchParams}:{searchParams:Promise<{work?:string;audience?:string}>}){
 const query=await searchParams,today=tokyoDay(),audience=(["self","partner","together","all"].includes(query.audience||"")?query.audience:"self") as Audience;
 const rows=audienceRecords(await listResume(),audience,today),works=[...new Set(rows.filter(r=>contributes(r,today)&&r.category==="劇団四季").map(r=>r.work_title))];
 const title=works.includes(query.work||"")?query.work!:works[0];let error="";
 let people:{performer_id:number;performer_name:string;role_id:number;role_name:string;appearance_count:number}[]=[];
 if(title){
 const work=await supabase.from("shiki_works").select("id,title").eq("title",title);
 if(work.error)error="作品を照合できません";else if(work.data.length===1){
 const roles=await supabase.from("cast_roles").select("id,role_name").eq("work_id",work.data[0].id);
 if(roles.error)error="役名を照合できません";else if(roles.data.length){
 const result=await supabase.rpc("cast_pin_role_stats",{p_role_ids:roles.data.map(r=>r.id)});
 if(result.error)error="歴代キャストを取得できません";else people=(result.data||[]) as typeof people;
 }
 }
 }
 const roleNames=[...new Set(people.map(p=>p.role_name))];
 return <main className="max-w-3xl mx-auto p-5 space-y-5"><Link href="/theater-log?tab=archive">← 作品・俳優アーカイブ</Link><h1 className="font-serif text-2xl">歴代キャストと私の観劇</h1><form><input type="hidden" name="audience" value={audience}/><label>照合する作品<select name="work" defaultValue={title} className="block w-full border p-3">{works.map(w=><option key={w}>{w}</option>)}</select></label><button className="border px-4 py-2 mt-3">照合</button></form>{!works.length&&<p>劇団四季の観劇済み記録を登録すると照合できます。</p>}{error&&<p role="alert">{error}</p>}
 {roleNames.map(role=>{const members=[...new Map(people.filter(p=>p.role_name===role).map(p=>[nameKey(p.performer_name),p])).values()],seen=members.filter(p=>castHistoryFor(rows,title,role,p.performer_name,today).length>0);
 return <section key={role} className="border p-4"><h2 className="font-serif text-lg">{role} ／ {seen.length}人を観劇</h2><p className="text-xs my-2">過去キャストDB収載 {new Set(members.map(p=>nameKey(p.performer_name))).size}人。週間予定・未確認を除きます。</p><ul>{members.map(p=>{const logs=castHistoryFor(rows,title,role,p.performer_name,today);return <li className="py-2 border-b" key={p.performer_id}><details><summary>{logs.length?"●":"○"} {p.performer_name} ／ {logs.length}回</summary>{logs.map(r=><p key={r.id}><Link href={"/theater-log/"+r.id}>{r.watched_on} {r.work_title} {r.start_time?.slice(0,5)}</Link></p>)}</details></li>})}</ul></section>})}
 </main>;
}
