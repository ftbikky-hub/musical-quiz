import { readDatabase } from "@/lib/weekly-cast/owner";
import { pushConfig, validPushReceipt } from "@/lib/weekly-cast/push";

// Background delivery can occur after the owner session expires. This token
// can only acknowledge one exact delivery; it grants no cast or key access.
export async function POST(request: Request) {
  if(request.headers.get("origin")!==new URL(request.url).origin ||
    !request.headers.get("content-type")?.startsWith("application/json"))
    return new Response(null,{status:403});
  const raw=await request.text();
  if(raw.length>2048) return new Response(null,{status:400});
  let body;
  try{body=JSON.parse(raw)}catch{return new Response(null,{status:400})}
  if(!["received","displayed","failed"].includes(body?.stage))return new Response(null,{status:400});
  const db=readDatabase();
  if(!db)return new Response(null,{status:503});
  try{
    const config=await pushConfig(db);
    if(!validPushReceipt(body.receipt,config.private_key))return new Response(null,{status:403});
    const r=body.receipt;
    const field=body.stage==="received"?"received_at":body.stage==="displayed"?"displayed_at":"display_error";
    const value=body.stage==="failed"?
      (typeof body.error==="string" && /^[A-Za-z]{1,60}$/.test(body.error)?body.error:"NotificationError"):
      new Date().toISOString();
    const saved=await db.from("wc_push_deliveries").update({[field]:value})
      .eq("alert_id",r.alertId).eq("subscription_id",r.subscriptionId)
      .not("attempted_at","is",null).is(field,null);
    return new Response(null,{status:saved.error?503:204});
  }catch{return new Response(null,{status:503})}
}
