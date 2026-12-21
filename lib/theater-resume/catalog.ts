export type CatalogEntry={id:string;kind:"work"|"theater";name:string;region:string|null;aliases:string[]};
export type TheaterCatalog={entries:CatalogEntry[];pairs:{work_id:string;theater_id:string}[]};
export function catalogKey(v:string){return v.normalize("NFKC").replace(/[\s　『』「」]/gu,"").toLocaleLowerCase("ja")}
export function catalogMatches(entry:CatalogEntry,q:string){const key=catalogKey(q);return !key||[entry.name,...entry.aliases].some(n=>catalogKey(n).includes(key))}
export function exactCatalog(entries:CatalogEntry[],kind:CatalogEntry["kind"],name:string){const found=entries.filter(e=>e.kind===kind&&[e.name,...e.aliases].some(n=>catalogKey(n)===catalogKey(name)));return found.length===1?found[0]:undefined}
