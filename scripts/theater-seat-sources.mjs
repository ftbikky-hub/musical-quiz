import robotsParser from "robots-parser";
import {load} from "cheerio";
import {mkdir,writeFile,readFile} from "node:fs/promises";
import {createHash} from "node:crypto";
const pdfSources=[];
const agent="TheatreNotesSeatResearch/1.0";
const origin="https://www.shiki.jp";
async function read(url){
 const r=await fetch(url,{headers:{"User-Agent":agent},redirect:"error",signal:AbortSignal.timeout(15000)});
 if(!r.ok)throw new Error("Source HTTP "+r.status);
 return r.text();
}
try {
 const cached=JSON.parse(await readFile("seat-research/index.json","utf8"));
 if(cached.length>=10){console.log("OFFLINE_SEAT_SOURCES",JSON.stringify(cached));process.exit(0);}
}catch{}
const raw=await read(origin+"/robots.txt"),robots=robotsParser(origin+"/robots.txt",raw);
console.log("ROBOTS_REVIEW",raw.slice(0,12000));
const url=origin+"/theatres/";
if(robots.isAllowed(url,agent)!==true)throw new Error("Robots permission not established; source discovery stopped");
const html=await read(url),$=load(html);
const links=[];
$("a[href]").each((_,node)=>{
 const href=$(node).attr("href");let u;try{u=new URL(href,url)}catch{return}
 if(u.origin!==origin)return;
 const text=$(node).text().replace(/\s+/gu," ").trim();
 if(/pdf|seat|座席|theatre/iu.test(u.pathname+" "+text))links.push({url:u.href,label:text.slice(0,100)});
});
console.log("SEAT_SOURCE_LINKS",JSON.stringify([...new Map(links.map(l=>[l.url,l])).values()]));

const theatreUrls=["4023","4024","4008","4026","1573","0918","0977","0921"].map(id=>origin+"/theatres/"+id+"/");
for(const page of theatreUrls){
 if(robots.isAllowed(page,agent)!==true){console.log("SOURCE_BLOCKED",page);continue;}
 await new Promise(r=>setTimeout(r,1000));
 const source=await read(page),dom=load(source),assets=[];
 dom("a[href],img[src],iframe[src]").each((_,node)=>{
  const attr=dom(node).attr("href")||dom(node).attr("src");let u;try{u=new URL(attr,page)}catch{return}
  const label=(dom(node).text()+" "+(dom(node).attr("alt")||"")).replace(/\s+/gu," ").trim();
  if(/seat|座席|\.pdf/iu.test(u.pathname+" "+label))assets.push({url:u.href,label:label.slice(0,120),context:dom(node).parent().parent().text().replace(/\s+/gu," ").trim().slice(0,1600)});
 });
 console.log("THEATRE_SEAT_ASSETS",JSON.stringify({page,title:dom("title").text(),assets:[...new Map(assets.map(a=>[a.url,a])).values()]}));
 for(const asset of assets.filter(a=>a.url.includes("/pdf_seat/")))pdfSources.push({page,title:dom("title").text(),url:asset.url,context:asset.context});
}

await mkdir("seat-research",{recursive:true});
const saved=[];
for(const source of [...new Map(pdfSources.map(p=>[p.url,p])).values()]){
 if(robots.isAllowed(source.url,agent)!==true)throw new Error("PDF blocked by robots");
 await new Promise(r=>setTimeout(r,1000));
 const response=await fetch(source.url,{headers:{"User-Agent":agent},redirect:"error",signal:AbortSignal.timeout(15000)});
 if(!response.ok)throw new Error("PDF HTTP "+response.status);
 const bytes=Buffer.from(await response.arrayBuffer());
 if(bytes.length>10000000||bytes.subarray(0,4).toString()!=="%PDF")throw new Error("Unexpected seating source");
 const file=source.url.split("/").pop();await writeFile("seat-research/"+file,bytes);
 saved.push({...source,file,sha256:createHash("sha256").update(bytes).digest("hex"),checkedAt:new Date().toISOString()});
}
await writeFile("seat-research/index.json",JSON.stringify(saved));
