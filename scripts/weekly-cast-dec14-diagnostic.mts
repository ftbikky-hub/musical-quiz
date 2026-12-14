import { load } from "cheerio";
import { officialReader } from "../lib/weekly-cast/source.ts";

const read = await officialReader();
const html = await read("https://www.shiki.jp/cast/weekly/0073_1573");
const $ = load(html);
console.log("Date:", $(".titleBox020 .date").text().trim());
for (const row of $(".generalFormTable tr").toArray()) {
  if ($(row).find("table").length) continue;
  const cells = $(row).children("td").toArray().map((cell) =>
    ($(cell).html() ?? "").replace(/\s+/g, " ").trim());
  if (cells.length) console.log("Cast row:", JSON.stringify(cells));
}
