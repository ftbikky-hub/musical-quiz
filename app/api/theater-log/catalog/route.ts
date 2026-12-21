import {journalCatalog} from "@/lib/theater-resume/catalog-store";
export const dynamic="force-dynamic";
export async function GET(){try{return Response.json(await journalCatalog(),{headers:{"Cache-Control":"private, no-store"}})}catch{return Response.json({error:"ログイン状態とマスタの接続を確認してください"},{status:401})}}
