"use client";
import sources from "@/lib/theater-seats/official-sources.json";
export function SeatSources(){return <details className="border p-4 my-4"><summary>公式座席図の原資料・版情報</summary><ul className="space-y-4 my-4">{sources.map(s=><li key={s.file}><strong>{s.theater}</strong><p>{s.context.match(/『[^』]+』/u)?.[0]} ／ 版 {s.version} ／ 取得 {s.checkedAt.slice(0,10)}</p><p>適用期間は資料との照合が必要です。</p><a href={s.url} target="_blank" rel="noreferrer" className="underline">公式PDFを開く ↗</a></li>)}</ul><p>旧名古屋四季劇場は、現劇場の図を代用せず原資料の確認を続けています。</p></details>}
