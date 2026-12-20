import { cookies } from "next/headers";
import { authClient } from "@/lib/weekly-cast/owner";
import { SHARED_SESSION_COOKIE } from "@/lib/shared-auth-cookie";
export async function POST(request:Request) {
  if(request.headers.get("origin")!==new URL(request.url).origin)return new Response(null,{status:403});
  const jar=await cookies(),token=jar.get("weekly-cast-session")?.value;
  if(!token)return new Response(null,{status:401});
  const {data,error}=await authClient().auth.getUser(token);
  if(error||!data.user)return new Response(null,{status:401});
  jar.set(SHARED_SESSION_COOKIE,token,{httpOnly:true,secure:process.env.NODE_ENV==="production",sameSite:"lax",path:"/",maxAge:3600});
  return new Response(null,{status:204});
}
