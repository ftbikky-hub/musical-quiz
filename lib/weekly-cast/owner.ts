import "server-only";
import { cookies } from "next/headers";
import { createClient } from "@supabase/supabase-js";
import { supabaseAdmin } from "@/lib/supabase/admin";

const cookieName = "weekly-cast-session";
export function authClient() {
  return createClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
    {
      auth: {
        persistSession: false,
        autoRefreshToken: false,
        detectSessionInUrl: false,
      },
    },
  );
}
export async function ownerDatabase() {
  const token = (await cookies()).get(cookieName)?.value;
  const owner = process.env.SHIKI_CAST_OWNER_ID;
  if (!owner || !token || !supabaseAdmin) return null;
  const { data, error } = await authClient().auth.getUser(token);
  return !error && data.user?.id === owner ? supabaseAdmin : null;
}

// 閲覧用の読み取りはアプリケーションサーバーから行う。
// service_role はこのモジュールを使うサーバー側コードから外へ渡さず、
// Supabase の anon/authenticated ロールには引き続き週間キャストを公開しない。
export function readDatabase() {
  return supabaseAdmin;
}

export async function setSession(token: string, expires: number) {
  (await cookies()).set(cookieName, token, {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "strict",
    path: "/cast/weekly",
    maxAge: expires,
  });
}
