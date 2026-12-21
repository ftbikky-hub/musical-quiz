import "server-only";
import {resumeStore} from "./store";
import type {TheaterCatalog,CatalogEntry} from "./catalog";
export async function journalCatalog():Promise<TheaterCatalog>{
 const {db,userId}=await resumeStore();
 async function all(table:string,columns:string){const values:Record<string,unknown>[]=[];for(let n=0;;n+=500){const r=await db.from(table).select(columns).or("owner_id.is.null,owner_id.eq."+userId).order("id").range(n,n+499);if(r.error)throw new Error("作品・劇場マスタを取得できません");values.push(...r.data as unknown as Record<string,unknown>[]);if(r.data.length<500)return values;}}
 const [entries,aliases,pairs]=await Promise.all([all("theater_catalog_entries","id,kind,name,region"),all("theater_catalog_aliases","id,entry_id,alias"),all("theater_catalog_pairs","id,work_id,theater_id")]);
 return {entries:entries.map(e=>({...e,aliases:aliases.filter(a=>a.entry_id===e.id).map(a=>String(a.alias))})) as CatalogEntry[],pairs:pairs.map(p=>({work_id:String(p.work_id),theater_id:String(p.theater_id)}))};
}
