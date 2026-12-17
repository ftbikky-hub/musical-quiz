import { verifySavedCast } from "@/lib/weekly-cast/verify";
import { readDatabase } from "@/lib/weekly-cast/owner";
import { castCronAuthorized } from "@/lib/weekly-cast/cron-auth";
import { dueCastScope } from "@/lib/weekly-cast/schedule";
import { runCast } from "@/lib/weekly-cast/run";
import { flushCastPush } from "@/lib/weekly-cast/push";

export const maxDuration=60;
export async function POST(request:Request) {
 const headers={"Cache-Control":"no-store, private"};
 const authorization=request.headers.get("authorization");
 const requested=request.headers.get("x-cast-scope")??"auto";
 if(!["auto","weekly","actual","both"].includes(requested))return new Response(null,{status:400,headers});
 if(!authorization || !/^CastCron \d{10}:[a-f0-9]{64}$/.test(authorization))
  return new Response(null,{status:401,headers});
 const db=readDatabase();
 if(!db)return new Response(null,{status:503,headers});
 const config=await db.from("wc_scheduler_config").select("secret").single();
 if(config.error || !config.data)return new Response(null,{status:503,headers});
 if(!castCronAuthorized(authorization,config.data.secret,new Date(),requested))
  return new Response(null,{status:401,headers});
 if(process.env.SHIKI_CAST_SOURCE_REVIEWED!=="true")
  return Response.json({status:"source-review-required"},{status:503,headers});
 try{
  const due=await dueCastScope(db);
  const setting=await db.from("wc_settings").select("enabled").single();
  if(setting.error || !setting.data)return new Response(null,{status:503,headers});
  const scope= !setting.data.enabled ? null : requested==="auto" ? due : requested as "weekly"|"actual"|"both";
  if(!scope)return Response.json({status:"not-due"},{headers});
  try{await runCast(db,requested==="auto"?"scheduled":"manual",undefined,scope,{afterSave:sheet=>verifySavedCast(db,sheet)})}
  finally{await flushCastPush(db)}
  return Response.json({status:"complete",scope},{headers});
 }catch{
  // runCast persists detailed errors privately. Never expose source/key details.
  return Response.json({status:"failed",details:"取得管理の実行履歴を確認してください"},{status:503,headers});
 }
}
