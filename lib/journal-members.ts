import { cookies } from "next/headers";
import { authClient } from "@/lib/weekly-cast/owner";
import { SHARED_SESSION_COOKIE } from "@/lib/shared-auth-cookie";
import {supabaseAdmin} from "@/lib/supabase/admin";
import { redirect } from "next/navigation";
import { supabase } from "@/lib/supabase/client";
import { JOURNAL_MEMBER_COOKIE, isMemberId, journalRedirectTarget } from "./member-names";
import type { Profile } from "@/lib/supabase/types";

export type JournalMember = Profile;

/** 公開プロフィールを読む。管理用キーの設定に名前選択を依存させない。
 * 認証トークン・メール・パスワードは返さない。 */
export async function listJournalMembers(): Promise<JournalMember[]> {
  const members: JournalMember[] = [];
  for (let offset = 0; ; offset += 1000) {
    const { data, error } = await supabase.from("profiles")
      .select("id, display_name, avatar_url").order("id").range(offset, offset + 999);
    if (error) throw error;
    const rows = (data ?? []) as JournalMember[];
    members.push(...rows.filter((row) => row.display_name?.trim()));
    if (rows.length < 1000) break;
  }
  return members.sort((a, b) => a.display_name.localeCompare(b.display_name, "ja"));
}

export async function findJournalMember(id: string): Promise<JournalMember | null> {
  if (!isMemberId(id)) return null;
  const { data, error } = await supabase.from("profiles")
    .select("id, display_name, avatar_url").eq("id", id).maybeSingle();
  if (error) throw error;
  return data?.display_name?.trim() ? data as JournalMember : null;
}

/** 共通セッションをAuthサーバーで検証する。名前Cookieを本人確認に使用しない。 */
export async function getCurrentJournalMember(): Promise<JournalMember | null> {
  const token = (await cookies()).get(SHARED_SESSION_COOKIE)?.value;
  if (!token) return null;
  const {data,error} = await authClient().auth.getUser(token);
  if(error||!data.user||!supabaseAdmin)return null;
  const binding=await supabaseAdmin.rpc("journal_member_for_auth",{p_auth_user_id:data.user.id});
  if(binding.error||typeof binding.data!=="string")return null;
  return findJournalMember(binding.data);
}

export async function requireJournalMember(redirectTo = "/theater-log"): Promise<JournalMember> {
  const member = await getCurrentJournalMember();
  if (!member) redirect(`/login?redirectTo=${encodeURIComponent(journalRedirectTarget(redirectTo))}`);
  return member;
}

export async function selectJournalMember(id: string) {
  if (!isMemberId(id)) throw new Error("登録済みのお名前を選んでください");
  (await cookies()).set(JOURNAL_MEMBER_COOKIE, id, {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: 60 * 60 * 24 * 180,
  });
}

export async function clearJournalMember() {
  (await cookies()).delete(JOURNAL_MEMBER_COOKIE);
}
