import {MemoryExport} from "@/components/theater-log/MemoryExport";
import Link from "next/link";
import {notFound} from "next/navigation";
import {deleteTheaterLog} from "../actions";
import {DeleteTheaterLogButton} from "@/components/theater-log/DeleteTheaterLogButton";
import {listResume,enrichResumeCast} from "@/lib/theater-resume/store";
import {seatLabel,attendeesOf} from "@/lib/theater-resume/model";
import {confirmResume,refreshResumeCast} from "../resume-actions";
export const dynamic="force-dynamic";export const maxDuration=240;
export default async function Page({params}:{params:Promise<{id:string}>}){
 const id=(await params).id;let row=(await listResume()).find(r=>r.id===id);if(!row)notFound();
 let warning="";
 try{await enrichResumeCast(row);row=(await listResume()).find(r=>r.id===id)!}catch{warning="キャストの自動照合を完了できませんでした。登録済み情報は保持しています。"}
 return <main className="max-w-2xl mx-auto w-full p-5 space-y-5">
  <Link href="/theater-log">← 私の観劇履歴書</Link><p>{row.watched_on} {row.start_time?.slice(0,5)} ／ {row.performance_slot==="matinee"?"マチネ":row.performance_slot==="soiree"?"ソワレ":"公演回未確認"}</p>
  <h1 className="text-2xl font-semibold">{row.work_title}</h1><p>{row.theater} ／ {row.category}</p>
  {attendeesOf(row).map(p=><section key={p.kind} className="border p-4"><h2>{p.kind==="self"?"私":p.display_name||"パートナー"}</h2><p>{seatLabel(p)||p.legacy_seat||"座席未登録"} {p.seat_block}</p><p>実支払額：{p.paid_amount==null?"未登録":p.paid_amount.toLocaleString("ja-JP")+"円"} ／ {p.status==="attended"?"観劇済み":p.status==="planned"?"予定":p.status}</p></section>)}
  <Link href={"/theater-log/read?log="+id}>チケット・キャスト表を読み取る</Link><MemoryExport rows={[row]} today={new Date().toLocaleDateString("sv-SE",{timeZone:"Asia/Tokyo"})} title={row.work_title}/>
  {warning&&<p role="status">{warning}</p>}
  <div className="flex gap-4"><Link href={"/theater-log/"+id+"/edit"}>編集</Link><form action={confirmResume}><input type="hidden" name="id" value={id}/><button>観劇済みを確認</button></form><form action={refreshResumeCast}><input type="hidden" name="id" value={id}/><button>キャストを再照合</button></form></div>
  <h2 className="font-semibold">出演者</h2><p className="text-sm">週間予定・未確認の候補は実績ランキングに含みません。</p>
  {row.casts.length?<ul className="space-y-2">{row.casts.map(c=><li key={c.id} className="border-b border-violet-100 py-2"><strong>{c.role_name||"出演者"}</strong>　{c.actor_name} <small>／ {c.confirmation==="confirmed"?"確認済み":c.confirmation==="planned"?"出演予定":"候補・未確認"} ／ {c.source_kind==="manual"?"本人登録":c.source_kind==="actual"?"前日実績":c.source_kind==="history"?"過去キャスト":"週間予定"}</small></li>)}</ul>:<p>公演回・出演者を確定できていません。手動登録または再照合できます。</p>}
  <DeleteTheaterLogButton id={id} action={deleteTheaterLog} className="text-sm text-red-700"/><h2 className="font-semibold">記念写真</h2><div className="grid grid-cols-2 gap-3">{row.photos.map(p=><figure key={p.id}>{/* eslint-disable-next-line @next/next/no-img-element */}<img src={"/theater-log/photo/"+p.id} alt={p.caption||"記念写真"} className="w-full rounded-xl"/><figcaption>{p.caption}</figcaption></figure>)}</div>
 </main>;
}