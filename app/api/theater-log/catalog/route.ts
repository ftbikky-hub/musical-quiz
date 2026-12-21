import {journalCatalog} from "@/lib/theater-resume/catalog-store";
import {getCurrentJournalMember} from "@/lib/journal-members";
export const dynamic="force-dynamic";
export async function GET(){const headers={"Cache-Control":"private, no-store"};try{if(!await getCurrentJournalMember())return Response.json({error:"ログインしてください"},{status:401,headers});return Response.json(await journalCatalog(),{headers})}catch{return Response.json({error:"マスタを取得できません。再試行してください"},{status:503,headers})}}
