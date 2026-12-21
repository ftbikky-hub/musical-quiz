import robotsParser from "robots-parser";
import {load} from "cheerio";
import {readFile,writeFile} from "node:fs/promises";
import {createHash} from "node:crypto";
const origin="https://www.shiki.jp",agent="TheatreNotesSeatResearch/1.0",file="seat-research/extended-index.json";
try{const saved=JSON.parse(await readFile(file,"utf8"));console.log("EXTENDED_OFFICIAL_SOURCES "+JSON.stringify(saved));process.exit(0)}catch{}
async function get(url,binary=false){await new Promise(r=>setTimeout(r,1000));const r=await fetch(url,{redirect:"error",headers:{"User-Agent":agent},signal:AbortSignal.timeout(15000)});if(!r.ok)throw Error("Official source HTTP "+r.status);return binary?Buffer.from(await r.arrayBuffer()):r.text()}
const robots=robotsParser(origin+"/robots.txt",await get(origin+"/robots.txt"));
async function allowed(url,binary=false){if(robots.isAllowed(url,agent)!==true)throw Error("Robots permission not established");return get(url,binary)}
const $=load(await allowed(origin+"/theatres/"));
const links=[];$("a[href]").each((_,n)=>{let url;try{url=new URL($(n).attr("href"),origin)}catch{return}const text=$(n).text().replace(/\s+/gu," ").trim();if(url.origin===origin&&/海|京都|名古屋|クラフティア|キャナル/u.test(text)&&/\/theatres\/[0-9]+\//u.test(url.pathname))links.push({url:url.href,name:text})});
const old=JSON.parse(await readFile("seat-research/index.json","utf8")),saved=[...old];
for(const link of [...new Map(links.map(l=>[l.url,l])).values()]){
 if(old.some(s=>s.page===link.url))continue;
 const dom=load(await allowed(link.url));
 for(const node of dom("a[href]").toArray()){
 const u=new URL(dom(node).attr("href"),link.url);if(u.origin!==origin||!u.pathname.includes("/pdf_seat/"))continue;
 if(saved.some(s=>s.url===u.href))continue;
 const bytes=await allowed(u.href,true);if(bytes.length>10000000||bytes.subarray(0,4).toString()!=="%PDF")throw Error("Unexpected PDF");
 const filename=u.pathname.split("/").pop();await writeFile("seat-research/"+filename,bytes);
 saved.push({page:link.url,title:dom("title").text(),url:u.href,context:dom(node).parent().parent().text().replace(/\s+/gu," ").trim().slice(0,1600),file:filename,sha256:createHash("sha256").update(bytes).digest("hex"),checkedAt:new Date().toISOString()});
 }
}
await writeFile(file,JSON.stringify(saved));console.log("EXTENDED_OFFICIAL_SOURCES "+JSON.stringify(saved));
