import { load } from "cheerio";
import { officialReader, parseCastPage } from "../lib/weekly-cast/source.ts";
const read = await officialReader();
const target = {kind: "actual" as const, url: "https://www.shiki.jp/cast/previous"};
const html = await read(target.url);
const $ = load(html);
console.log("SOURCE_DATE",$("#mainArea > .titleBox").text().trim());
for(const h of $("#mainArea > h3").toArray()) {
 const box=$(h).next(".generalFormTable");
 console.log("STRUCTURE",JSON.stringify({heading:$(h).text().trim(),tables:box.find("table").length,roles:box.find("table.inTable").length,outer:box.children("table").map((_,t)=>$(t).children("tbody").children("tr").map((_,r)=>({cells:$(r).children().map((_,c)=>({tag:c.tagName,span:$(c).attr("colspan")??null,nested:$(c).find("table").length,text:$(c).find("table").length?null:$(c).text().trim().slice(0,200)})).get()})).get()).get()}));
}
try{const sheets=parseCastPage(html,target);console.log("PARSED",sheets.map(s=>({work:s.work,count:s.entries.length})))}catch(e){console.log("PARSE_ERROR",e instanceof Error?e.message:String(e));process.exitCode=1}

// Diagnose only on explicit changes to this script.
