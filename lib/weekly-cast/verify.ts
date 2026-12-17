import { isDeepStrictEqual } from "node:util";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { CastSheet, Entry } from "./model.ts";
export function castEntriesEqual(before: Entry[], after: Entry[]) {
 const canonical=(entries:Entry[])=>entries.map(e=>[e.category,e.role,e.actor,e.raw,e.slots.map(s=>[s.date,s.session])])
  .sort((a,b)=>JSON.stringify(a).localeCompare(JSON.stringify(b)));
 return isDeepStrictEqual(canonical(before),canonical(after));
}
export async function verifySavedCast(db:SupabaseClient,sheet:CastSheet) {
 const {data:saved,error}=await db.from("wc_current")
  .select("entries,ends,period_raw,updated_raw,url,theater")
  .eq("kind",sheet.kind).eq("starts",sheet.starts)
  .eq("work",sheet.work).eq("performance",sheet.performance).eq("city",sheet.city).single();
 if(error || !saved || saved.ends!==sheet.ends || saved.url!==sheet.url ||
  saved.period_raw!==sheet.periodRaw || saved.updated_raw!==sheet.updatedRaw ||
  saved.theater!==sheet.theater || !castEntriesEqual(saved.entries,sheet.entries))
  throw new Error("公式掲載と保存内容が一致しません（"+sheet.performance+"）");
}
