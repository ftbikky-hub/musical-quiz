import { cookies } from "next/headers";
import { authClient } from "@/lib/weekly-cast/owner";
import { SHARED_SESSION_COOKIE } from "@/lib/shared-auth-cookie";
export async function POST(request:Request) {
  if(request.headers.get("origin")!==new URL(request.url).origin || !request.headers.get("content-type")?.startsWith("application/json")) return new Response(null,{status:403});
  const raw=await request.text();if(raw.length>12000)return new Response(null,{status:400});
  let token;try{token=JSON.parse(raw).access_token}catch{return new Response(null,{status:400})}
  if(typeof token!=="string"||token.length>10000)return new Response(null,{status:400});
  const {data,error}=await authClient().auth.getUser(token);
  if(error||!data.user)return new Response(null,{status:401});
  (await cookies()).set(SHARED_SESSION_COOKIE,token,{httpOnly:true,secure:process.env.NODE_ENV==="production",sameSite:"lax",path:"/",maxAge:3600});
  return new Response(null,{status:204,headers:{"Cache-Control":"private,no-store"}});
}
export async function DELETE(request:Request) {
  if(request.headers.get("origin")!==new URL(request.url).origin)return new Response(null,{status:403});
  const jar=await cookies();jar.delete(SHARED_SESSION_COOKIE);
  jar.set("weekly-cast-session","",{httpOnly:true,path:"/cast/weekly",maxAge:0});
  jar.delete("theatre-journal-member");
  return new Response(null,{status:204});
}
