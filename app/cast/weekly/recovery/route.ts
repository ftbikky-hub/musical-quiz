import { recoveryClient, saveRecoveryToken } from "@/lib/weekly-cast/owner";

export async function GET(request: Request) {
  const incoming = new URL(request.url);
  const next = new URL("/cast/weekly?tab=alerts&recovery=expired", incoming.origin);
  const code = incoming.searchParams.get("code");
  if (code && code.length < 200 && process.env.SHIKI_CAST_OWNER_ID) {
    const flowId = incoming.searchParams.get("sb_flow_id");
    const { data, error } = await (await recoveryClient()).auth.exchangeCodeForSession(code, flowId ? { flowId } : undefined);
    if (!error && "redirectType" in data && data.redirectType === "recovery" && data.session &&
        data.user?.id === process.env.SHIKI_CAST_OWNER_ID) {
      await saveRecoveryToken(data.session.access_token);
      next.searchParams.set("recovery", "password");
    }
  }
  return Response.redirect(next, 303);
}
