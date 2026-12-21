"use client";
import {useEffect,useState} from "react";
import {catalogMatches,catalogKey,exactCatalog,type TheaterCatalog,type CatalogEntry} from "@/lib/theater-resume/catalog";
export function CatalogFields({work,theater,onWork,onTheater,workId,theaterId}:{work:string;theater:string;onWork:(v:string)=>void;onTheater:(v:string)=>void;workId?:string|null;theaterId?:string|null}){
 const [data,setData]=useState<TheaterCatalog>({entries:[],pairs:[]}),[loaded,setLoaded]=useState(false),[error,setError]=useState(""),[retry,setRetry]=useState(0);
 const [selectedWork,setWork]=useState(workId||""),[selectedTheater,setTheater]=useState(theaterId||""),[newWork,setNewWork]=useState(false),[newTheater,setNewTheater]=useState(false),[open,setOpen]=useState<"work"|"theater"|null>(null);
 useEffect(()=>{const c=new AbortController();fetch("/api/theater-log/catalog",{signal:c.signal,cache:"no-store"}).then(async r=>{const d=await r.json();if(!r.ok)throw new Error(d.error);setData(d);setLoaded(true);setError("")}).catch(e=>{if(!c.signal.aborted)setError(e instanceof Error?e.message:"マスタを読み込めません")});return()=>c.abort()},[retry]);
 const w=data.entries.find(e=>e.id===selectedWork&&e.kind==="work"&&catalogKey(e.name)===catalogKey(work))||exactCatalog(data.entries,"work",work);
 const t=data.entries.find(e=>e.id===selectedTheater&&e.kind==="theater"&&catalogKey(e.name)===catalogKey(theater))||exactCatalog(data.entries,"theater",theater);
 function choose(entry:CatalogEntry){if(entry.kind==="work"){setWork(entry.id);onWork(entry.name);setNewWork(false)}else{setTheater(entry.id);onTheater(entry.name);setNewTheater(false)}setOpen(null)}
 function field(kind:"work"|"theater",value:string,chosen:CatalogEntry|undefined,create:boolean){
  const pairs=new Set(data.pairs.filter(p=>p.work_id===w?.id).map(p=>p.theater_id));
  const found=data.entries.filter(e=>e.kind===kind&&catalogMatches(e,value)).sort((a,b)=>(kind==="theater"?Number(pairs.has(b.id))-Number(pairs.has(a.id)):0)||a.name.localeCompare(b.name,"ja")).slice(0,12);
  const label=kind==="work"?"作品名":"劇場名";
  return <div className="catalog-field"><label>{label}<input type="search" aria-label={label} role="combobox" aria-expanded={open===kind} aria-controls={"catalog-"+kind} autoComplete="off" value={value} required={kind==="work"} onFocus={()=>setOpen(kind)} onChange={e=>{setOpen(kind);if(kind==="work"){onWork(e.target.value);setWork("");setNewWork(false)}else{onTheater(e.target.value);setTheater("");setNewTheater(false)}}}/></label>
  <input type="hidden" name={kind==="work"?"work_title":"theater"} value={chosen?.name||value}/>
  <input type="hidden" name={kind==="work"?"catalog_work_id":"catalog_theater_id"} value={chosen?.id||""}/>
  <input type="hidden" name={kind==="work"?"allow_new_work":"allow_new_theater"} value={create&&!chosen?"yes":"no"}/>
  {chosen&&<p className="catalog-selected">✓ 選択済み：{chosen.name}</p>}
  {open===kind&&<div id={"catalog-"+kind} role="listbox" aria-label={label+"の検索候補"}>{found.map(entry=><button type="button" role="option" aria-selected={chosen?.id===entry.id} key={entry.id} onClick={()=>choose(entry)}>{entry.name}{kind==="theater"&&pairs.has(entry.id)&&<small> 上演実績あり</small>}</button>)}
   {loaded&&!chosen&&!found.length&&value.trim()&&<button type="button" disabled={create} onClick={()=>{if(kind==="work")setNewWork(true);else setNewTheater(true);setOpen(null)}}>候補にない{kind==="work"?"作品":"劇場"}「{value}」を新規追加</button>}
  </div>}
  {create&&!chosen&&<p className="catalog-selected">新規追加：{value}</p>}
  </div>;
 }
 return <fieldset className="catalog-fields"><legend>作品と劇場を選ぶ</legend>{!loaded&&!error&&<p role="status">マスタを読み込み中…</p>}{error&&<p role="alert">{error}<button type="button" onClick={()=>setRetry(n=>n+1)}>再読み込み</button></p>}
 {field("work",work,w,newWork)}{field("theater",theater,t,newTheater)}
 <style jsx>{`.catalog-fields{min-width:0}.catalog-field{margin:.8rem 0;position:relative}.catalog-selected{color:#294d3c!important;background:#e8f0e8;padding:.5rem;border-left:4px solid #3b6b4d}.catalog-field [role=listbox]{border:2px solid #8d7952;background:white;max-height:260px;overflow:auto}.catalog-field [role=option],.catalog-field [role=listbox] button{display:block;width:100%;text-align:left;padding:.8rem;border-bottom:1px solid #d0c4af;min-height:44px}.catalog-field [aria-selected=true]{background:#e3cf99;color:#152434}`}</style>
 </fieldset>;
}
