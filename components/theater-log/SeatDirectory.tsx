"use client";
import {useState} from "react";
import {OfficialSeatMap} from "./OfficialSeatMap";
import {matchesPerformance,type SeatLayout} from "@/lib/theater-seats/model";
import {nameKey} from "@/lib/theater-resume/model";
type Source={file:string;title:string;url:string;page:string;context:string;checkedAt:string;sha256:string};
export function SeatDirectory({layouts,sources,today,work="",theater="",date=""}:{layouts:SeatLayout[];sources:Source[];today:string;work?:string;theater?:string;date?:string}){
 const regionOf=(name:string)=>/大阪|京都|関西/u.test(name)?"関西":/名古屋|愛知/u.test(name)?"東海":/クラフティア|キャナル|福岡/u.test(name)?"九州":"関東";
 const sourceName=(s:Source)=>s.title.split("|")[0].trim(),label=(s:Source)=>s.context.match(/『([^』]+)』/u)?.[1]||s.file;
 const initial=layouts.find(l=>matchesPerformance(l,work,theater)&&(!l.validFrom||!date||date>=l.validFrom)&&(!l.validTo||!date||date<=l.validTo));
 const [region,setRegion]=useState(""),[query,setQuery]=useState(theater),[file,setFile]=useState(initial?initial.sourceUrl.split("/").at(-1)||"":""),[venue,setVenue]=useState(sources.some(s=>sourceName(s)===theater)?theater:"");
 const visible=sources.filter(s=>(!region||regionOf(sourceName(s))===region)&&(!query||nameKey(sourceName(s)+" "+s.context).includes(nameKey(query))));
 const theaters=[...new Set(visible.map(sourceName))],versions=visible.filter(s=>!venue||sourceName(s)===venue),source=sources.find(s=>s.file===file),layout=layouts.find(l=>l.sourceUrl===source?.url);
 return <section><div className="directory-controls"><label>地域<select aria-label="地域" value={region} onChange={e=>{setRegion(e.target.value);setVenue("");setFile("")}}><option value="">全国</option>{["関東","東海","関西","九州"].map(r=><option key={r}>{r}</option>)}</select></label>
 <label>劇場・作品を検索<input aria-label="劇場・作品を検索" type="search" value={query} onChange={e=>{setQuery(e.target.value);setVenue("");setFile("")}}/></label></div>
 <div className="theater-list" role="group" aria-label="劇場一覧">{theaters.map(t=><button type="button" key={t} aria-pressed={venue===t} onClick={()=>{setVenue(t);setFile(visible.find(s=>sourceName(s)===t)?.file||"")}}>{t}<small>{regionOf(t)}</small></button>)}</div>
 <label>作品・座席図の版<select aria-label="作品・座席図の版" value={file} onChange={e=>setFile(e.target.value)}><option value="">座席図を選択</option>{versions.map(s=><option key={s.file} value={s.file}>{label(s)} ／ {s.file}{layouts.some(l=>l.sourceUrl===s.url)?"":"（公式PDF）"}</option>)}</select></label>
 {layout?<OfficialSeatMap key={layout.id} rows={[]} today={today} layouts={[layout]} publicMode/>:source?<section><h2>{label(source)}</h2><p role="status">公式PDFを閲覧できます。座席ごとの検索・タップは準備中です。</p><iframe title="公式座席図PDF" src={source.url} style={{width:"100%",height:"65vh",border:"1px solid #a99a7e"}}/><a href={source.url} target="_blank" rel="noreferrer">公式座席図PDFを開く ↗</a></section>:<p>劇場と作品・座席図の版を選んでください。</p>}
 {source&&<p className="source">出典：<a href={source.url} target="_blank" rel="noreferrer">{sourceName(source)} 公式座席図</a> ／ 取得 {source.checkedAt.slice(0,10)} ／ 版 {source.file}</p>}
 {!visible.length&&<p role="status">条件に一致する収集済み座席図はありません。</p>}
 <style jsx>{`label{display:block;font-size:.9rem;margin:12px 0}input,select{display:block;width:100%;padding:12px;border:2px solid #9a896b;background:#fffdf8;min-height:44px;max-width:100%}.directory-controls{display:grid;grid-template-columns:repeat(auto-fit,minmax(220px,1fr));gap:14px}.theater-list{display:grid;grid-template-columns:repeat(auto-fit,minmax(160px,1fr));gap:8px;margin:16px 0}.theater-list button{padding:12px;border:1px solid #ac9872;text-align:left;background:#fffdf8;min-height:60px}.theater-list small{display:block;color:#756954}.theater-list [aria-pressed=true]{background:#172839;color:white}.source{font-size:.8rem;overflow-wrap:anywhere}a{text-decoration:underline}`}</style>
 </section>;
}
