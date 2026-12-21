import robotsParser from "robots-parser";
import {load} from "cheerio";
import {readFile,writeFile,mkdir} from "node:fs/promises";
const targets=[["オーチャードホール","https://www.bunkamura.co.jp/orchard/"],["京都コンサートホール","https://www.kyotoconcerthall.org/"],["東京オペラシティ コンサートホール","https://www.operacity.jp/concert/"],["東京芸術劇場 コンサートホール","https://www.geigeki.jp/"]];
const agent="TheatreNotesSeatResearch/1.0",path="concert-research/sources.json";
try{console.log("OFFICIAL_CONCERT_SOURCES "+await readFile(path,"utf8"));process.exit(0)}catch{}
async function read(url){await new Promise(r=>setTimeout(r,1000));const r=await fetch(url,{headers:{"User-Agent":agent},redirect:"error",signal:AbortSignal.timeout(15000)});if(!r.ok)throw Error("HTTP "+r.status);return r.text()}
const out=[];
for(const [theater,page] of targets){
 try{const origin=new URL(page).origin,robots=robotsParser(origin+"/robots.txt",await read(origin+"/robots.txt"));if(robots.isAllowed(page,agent)!==true)throw Error("Robots permission not established");
 const $=load(await read(page)),links=[];$("a[href]").each((_,a)=>{let url;try{url=new URL($(a).attr("href"),page)}catch{return}const label=$(a).text().replace(/\s+/gu," ").trim();if(url.origin===origin&&/座席|seat/iu.test(label+" "+url.pathname)&&robots.isAllowed(url.href,agent)===true)links.push({url:url.href,label})});
 out.push({theater,page,title:$("title").text(),checkedAt:new Date().toISOString(),links:[...new Map(links.map(l=>[l.url,l])).values()]});
 }catch(e){out.push({theater,page,status:"source_unverified",reason:e.message})}
}
await mkdir("concert-research",{recursive:true});await writeFile(path,JSON.stringify(out));console.log("OFFICIAL_CONCERT_SOURCES "+JSON.stringify(out));
