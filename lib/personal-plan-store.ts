import { supabaseAdmin } from "@/lib/supabase/admin";
import { getCurrentJournalMember } from "@/lib/journal-members";
import type { PersonalPlan } from "./plans";

export const PLAN_COLUMNS = "id,title,kind,status,date,time,end_date,end_time,venue,memo,url,work_id,deadline_date,deadline_time,result_date,result_time,source_uid,created_at,updated_at";
export class PlanStoreError extends Error { constructor(message: string, public status: number) { super(message); } }
export async function planStore() {
  const member = await getCurrentJournalMember();
  if (!member) throw new PlanStoreError("ログインしてからご利用ください。", 401);
  if (!supabaseAdmin) throw new PlanStoreError("予定の保存設定がまだ完了していません。", 503);
  return { db: supabaseAdmin, userId: member.id };
}
export function planDbError(error: { code?: string } | null) {
  if (!error) return;
  if (["42P01", "PGRST205"].includes(error.code || "")) throw new PlanStoreError("予定の保存用テーブルが未作成です。初回設定用SQLを実行してください。", 503);
  if (error.code === "23505") throw new PlanStoreError("このカレンダーの予定は取り込み済みです。", 409);
  throw new PlanStoreError("予定を保存・取得できませんでした。時間をおいてお試しください。", 503);
}
export function planErrorResponse(error: unknown) {
  if (error instanceof PlanStoreError) return Response.json({ error: error.message }, { status: error.status, headers: { "Cache-Control": "private, no-store" } });
  return Response.json({ error: "処理できませんでした。もう一度お試しください。" }, { status: 500, headers: { "Cache-Control": "private, no-store" } });
}
export function checkPlanOrigin(request: Request) {
  const origin = request.headers.get("origin");
  const url=new URL(request.url),host=request.headers.get("host");
  // Next's internal request URL can use localhost behind a proxy. Host is the
  // browser's target authority; unlike Origin it cannot be set by page scripts.
  const expected=host?url.protocol+"//"+host:url.origin;
  if (!origin || origin !== expected) throw new PlanStoreError("この画面からもう一度操作してください。", 403);
}
export async function listPersonalPlans(): Promise<PersonalPlan[]> {
  const { db, userId } = await planStore();
  const rows: PersonalPlan[] = [];
  for (let offset = 0; ; offset += 1000) {
    const { data, error } = await db.from("personal_plans").select(PLAN_COLUMNS).eq("user_id", userId).order("date").order("id").range(offset, offset + 999);
    planDbError(error);
    rows.push(...(data || []) as PersonalPlan[]);
    if ((data || []).length < 1000) break;
  }
  return rows;
}

export async function planCatalogFields(plan:Pick<PersonalPlan,"title"|"venue"|"kind">,raw:unknown,session:Awaited<ReturnType<typeof planStore>>){
 if(!raw||typeof raw!=="object"||!("catalog_work_id" in raw)||!["theatre","concert"].includes(plan.kind))return {};
 const input=raw as Record<string,unknown>,result:Record<string,string|null>={};
 for(const [kind,name,key] of [["work",plan.title,"catalog_work_id"],["theater",plan.venue,"catalog_theater_id"]] as const){
  if(!name){result[key]=null;continue;}
  const resolved=await session.db.rpc("resolve_theater_catalog",{p_owner:session.userId,p_kind:kind,p_name:name,p_id:input[key]||null,p_create:input[kind==="work"?"allow_new_work":"allow_new_theater"]==="yes"});
  if(resolved.error)throw new PlanStoreError("作品・劇場を候補から選択するか、新規追加を確認してください。",400);
  result[key]=resolved.data;
 }
 return result;
}
