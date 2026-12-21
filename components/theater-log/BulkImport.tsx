"use client";
import {useRef,useState,type FormEvent} from "react";
import {useRouter} from "next/navigation";
import type {migrationCandidates} from "@/lib/theater-resume/model";
type Candidate=ReturnType<typeof migrationCandidates>[number];
type Item={source:string;status:"success"|"skipped"|"failed";id?:string;message?:string};
export function BulkImport({candidates,onComplete}:{candidates:Candidate[];onComplete?:()=>void}){
 const router=useRouter(),locked=useRef(false),[selected,setSelected]=useState<string[]>([]),[pending,setPending]=useState(false),[done,setDone]=useState(0),[total,setTotal]=useState(0),[items,setItems]=useState<Item[]>([]),[error,setError]=useState("");
 const key=(c:Candidate)=>c.source+":"+c.sourceId,counts=(status:string)=>items.filter(i=>i.status===status).length;
 async function submit(e:FormEvent<HTMLFormElement>){e.preventDefault();if(locked.current)return;
  if(!selected.length){setError("取り込む候補を選んでください");return}
  locked.current=true;setPending(true);setError("");setDone(0);setTotal(selected.length);setItems([]);const all:Item[]=[];
  try{for(let n=0;n<selected.length;n+=3){const batch=selected.slice(n,n+3);
   try{const response=await fetch("/api/theater-log/import",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({sources:batch})});const data=await response.json();
    if(!response.ok)throw new Error(data.error||"登録できません");
    all.push(...data.items);
   }catch(e){all.push(...batch.map(source=>({source,status:"failed" as const,message:e instanceof Error?e.message:"接続を確認して再試行してください"})));}
   setItems([...all]);setDone(Math.min(n+3,selected.length));
  }
  setSelected(all.filter(i=>i.status==="failed").map(i=>i.source));onComplete?.();router.refresh();
  }finally{locked.current=false;setPending(false)}
 }
 return <form onSubmit={submit} aria-busy={pending}>
 {error&&<p role="alert">{error}</p>}
 {(pending||items.length>0)&&<div role="status" aria-live="polite" style={{padding:12,border:"2px solid #806228",background:"#fff8e7",marginBlock:12}}>
 <strong>{pending?"登録処理中":"一括登録の結果"}：{done} / {total}件</strong><progress aria-label="登録の進捗" max={Math.max(total,1)} value={done} style={{display:"block",width:"100%"}}/>
 <p>成功 {counts("success")}件 ／ 失敗 {counts("failed")}件 ／ 重複スキップ {counts("skipped")}件</p>
 {items.some(i=>i.status==="failed")&&<p>失敗した候補だけ選択を残しています。{items.find(i=>i.status==="failed")?.message}</p>}
 {!pending&&<button type="button" onClick={()=>{onComplete?.();router.refresh()}}>登録後の観劇履歴を確認</button>}
 </div>}
 <label><input type="checkbox" disabled={pending} checked={candidates.length>0&&selected.length===candidates.length} onChange={e=>setSelected(e.target.checked?candidates.map(key):[])}/> すべて選択</label>
 <div className="bulk-candidates" style={{maxHeight:420,overflow:"auto"}}>{candidates.map(c=><label key={key(c)} style={{display:"flex",gap:10,padding:12,borderBottom:"1px solid #c7bca8",background:selected.includes(key(c))?"#f1e3c3":"#fffdf8"}}><input type="checkbox" name="source" disabled={pending} checked={selected.includes(key(c))} value={key(c)} onChange={e=>setSelected(e.target.checked?[...selected,key(c)]:selected.filter(v=>v!==key(c)))}/><span><strong>{c.date} {c.time}　{c.title}</strong><small style={{display:"block"}}>{c.venue} ／ {c.source==="activity"?"行動記録":"予定"}</small></span></label>)}</div>
 <button type="submit" disabled={pending||!candidates.length} style={{padding:14,marginTop:12,background:"#142333",color:"#fff8e7",border:"2px solid #806228"}}>{pending?"登録中…":"選択した候補を一括登録"}</button>
 </form>;
}
