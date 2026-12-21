"use client";
import {useState} from "react";
import {summarize,type ResumeRecord} from "@/lib/theater-resume/model";
export function MemoryExport({rows,today,title,yearbook=false}:{rows:ResumeRecord[];today:string;title:string;yearbook?:boolean}){
 const [busy,setBusy]=useState(false),[error,setError]=useState("");
 async function save(){
 setBusy(true);setError("");
 try{
 const canvas=document.createElement("canvas");canvas.width=1080;canvas.height=yearbook?1440:1080;
 const c=canvas.getContext("2d");if(!c)throw Error("画像を生成できません");
 const stats=summarize(rows,today);c.fillStyle="#111c2a";c.fillRect(0,0,1080,canvas.height);
 c.strokeStyle="#b69a61";c.lineWidth=2;c.strokeRect(44,44,992,canvas.height-88);
 c.fillStyle="#d4bb83";c.font="22px serif";c.fillText("THEATRE NOTES  /  MEMORIES",90,114);
 c.fillStyle="#f3ecdf";c.font="46px serif";c.fillText(title.slice(0,22),90,220,890);
 c.font="26px sans-serif";
 if(yearbook){c.fillText("舞台 "+stats.theatre+"回  ·  コンサート "+stats.concerts+"回",90,310);
 c.fillStyle="#c6bba7";c.fillText("心に残る作品",90,415);c.fillStyle="#f3ecdf";
 stats.works.slice(0,8).forEach((w,i)=>c.fillText(w.label+"  "+w.count+"回",90,485+i*77,890));
 }else{const r=rows[0];if(r){c.fillText(r.watched_on+"  "+(r.start_time?.slice(0,5)||""),90,330);c.fillText(r.theater||"",90,400,890);c.font="22px sans-serif";c.fillText("幕が下りても、物語はつづく。",90,760,890)}}
 c.fillStyle="#b69a61";c.font="18px serif";c.fillText("MY THEATRE RESUME",90,canvas.height-95);
 const blob=await new Promise<Blob>((resolve,reject)=>canvas.toBlob(b=>b?resolve(b):reject(Error("画像を保存できません")),"image/png"));
 const url=URL.createObjectURL(blob),a=document.createElement("a");a.href=url;a.download=yearbook?"theatre-yearbook.png":"theatre-memory.png";a.click();setTimeout(()=>URL.revokeObjectURL(url),60000);
 }catch(e){setError(e instanceof Error?e.message:"画像を保存できません")}finally{setBusy(false)}
 }
 return <div><button type="button" onClick={save} disabled={busy}>{busy?"画像を作成中…":yearbook?"年鑑を画像で保存":"観劇記念カードを保存"}</button>{error&&<p role="alert">{error}</p>}<small className="block mt-2">氏名・座席番号・チケット代は共有画像に含みません。</small></div>;
}
