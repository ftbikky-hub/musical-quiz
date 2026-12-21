import {importResumeChunk} from "@/lib/theater-resume/import";
import {getCurrentJournalMember} from "@/lib/journal-members";
import {checkPlanOrigin,PlanStoreError} from "@/lib/personal-plan-store";
export const maxDuration=60;
export async function POST(request:Request){
 try{checkPlanOrigin(request);if(!await getCurrentJournalMember())return Response.json({error:"ログインしてください"},{status:401,headers:{"Cache-Control":"private, no-store"}});const text=await request.text();if(text.length>1000)return Response.json({error:"候補が多すぎます"},{status:413});
  const body=JSON.parse(text);return Response.json({items:await importResumeChunk(body.sources)},{headers:{"Cache-Control":"private, no-store"}});
 }catch(e){return Response.json({error:e instanceof Error?e.message:"登録できません"},{status:e instanceof PlanStoreError?e.status:400,headers:{"Cache-Control":"private, no-store"}})}
}
