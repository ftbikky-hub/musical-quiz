import {load} from "cheerio";
import robotsParser from "robots-parser";
import {mkdir,readFile,writeFile} from "node:fs/promises";
await mkdir("ticket-research",{recursive:true});
try{
 const prior=await readFile("ticket-research/unavailable.json","utf8").catch(()=>null);
 if(prior){console.log("TICKET_RESEARCH_UNAVAILABLE_CACHED",prior);process.exit(0)}
const origin="https://www.shiki.jp",agent="TheatreNotesTicketResearch/1.0";
await mkdir("ticket-research",{recursive:true});
async function raw(url,file){
 try{return await readFile("ticket-research/"+file,"utf8")}catch{}
 const r=await fetch(url,{headers:{"User-Agent":agent},redirect:"error",signal:AbortSignal.timeout(20000)});
 if(!r.ok)throw new Error("Official source HTTP "+r.status);
 const text=await r.text();await writeFile("ticket-research/"+file,text);return text;
}
const robots=robotsParser(origin+"/robots.txt",await raw(origin+"/robots.txt","robots.txt"));
const sources=[],seen=new Set();
async function inspect(url){
 if(seen.has(url))return [];seen.add(url);
 if(!url.startsWith(origin+"/")||robots.isAllowed(url,agent)!==true)throw new Error("Source robots permission not established");
 await new Promise(r=>setTimeout(r,1000));
 const html=await raw(url,encodeURIComponent(url.slice(origin.length))+".html"),$=load(html);
 const links=[];$("a[href]").each((_,a)=>{try{
  const u=new URL($(a).attr("href"),url);if(u.origin!==origin)return;
  const text=($(a).text()+" "+($(a).find("img").attr("alt")||"")).replace(/\s+/gu," ").trim();
  if(/applause|stage_schedule|price|料金|チケット/iu.test(u.pathname+" "+text))links.push({url:u.href,text:text.slice(0,150),context:$(a).parent().text().replace(/\s+/gu," ").trim().slice(0,500)});
 }catch{}});
 const tables=[];$("table").each((_,table)=>{const text=$(table).text();if(/円|料金|一般|会員/u.test(text))tables.push({context:$(table).parent().text().replace(/\s+/gu," ").trim().slice(0,700),rows:$(table).find("tr").map((_,tr)=>[$(tr).find("th,td").map((_,c)=>$(c).text().replace(/\s+/gu," ").trim()).get()]).get()});});
 console.log("OFFICIAL_TICKET_SOURCE",JSON.stringify({url,title:$("title").text(),links:[...new Map(links.map(x=>[x.url,x])).values()],tables}));
 sources.push({url,title:$("title").text(),tables});return links;
}
const links=await inspect(origin+"/theatres/4023/");
const discovered=[...links];
if(!discovered.some(l=>l.url.includes("/applause/"))){
 const entry=links.find(l=>new URL(l.url).pathname==="/tickets/");
 if(entry)discovered.push(...await inspect(entry.url));
}
const schedule=discovered.find(l=>new URL(l.url).pathname==="/stage_schedule/lists/");
if(schedule)discovered.push(...await inspect(schedule.url));
const scheduleWorks=discovered.filter(l=>/アナと雪の女王|ウィキッド/u.test(l.text)&&new URL(l.url).pathname.startsWith("/stage_schedule/")).map(l=>l.url);
let works=[...new Set([...scheduleWorks,...discovered.map(l=>l.url).filter(u=>/\/applause\/(anayuki|wicked)(\/|$)/u.test(u)&&!u.includes("#")&&!u.includes("?"))])].slice(0,3);
if(!works.length)works=[origin+"/applause/anayuki/",origin+"/applause/wicked/"];
for(const work of works){
 const pages=await inspect(work);
 for(const price of pages.filter(l=>/料金|price/u.test(l.text+" "+l.url)).slice(0,2))await inspect(price.url);
}
await writeFile("ticket-research/index.json",JSON.stringify(sources));

}catch(error){
 const reason=String(error?.message||error);
 await writeFile("ticket-research/unavailable.json",JSON.stringify({reason,checkedAt:new Date().toISOString()}));
 console.log("TICKET_RESEARCH_UNAVAILABLE",reason);
}
