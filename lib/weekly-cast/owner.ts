import "server-only";
import { SHARED_SESSION_COOKIE } from "@/lib/shared-auth-cookie";
import { cookies } from "next/headers";
import { createClient } from "@supabase/supabase-js";
import { supabaseAdmin } from "@/lib/supabase/admin";

const cookieName = "weekly-cast-session";
const recoveryName = "weekly-cast-recovery";
const recoveryToken = recoveryName + "-token";
const recoveryOptions = {
  httpOnly: true,
  secure: process.env.NODE_ENV === "production",
  sameSite: "lax" as const,
  path: "/cast/weekly",
  maxAge: 900,
};
export const recoveryUrl = "https://musical-quiz-delta.vercel.app/cast/weekly/recovery";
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
  const jar = await cookies();
  const token = jar.get(cookieName)?.value || jar.get(SHARED_SESSION_COOKIE)?.value;
  const owner = process.env.SHIKI_CAST_OWNER_ID;
  if (!owner || !token || !supabaseAdmin) return null;
  const { data, error } = await authClient().auth.getUser(token);
  return !error && data.user?.id === owner ? supabaseAdmin : null;
}

export async function recoveryClient() {
  const jar = await cookies();
  const isVerifier = (key: string) => /^weekly-cast-recovery(?:-flows|-flow-[a-f0-9]{32})?-code-verifier$/.test(key);
  return createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!, {
    auth: {
      flowType: "pkce",
      autoRefreshToken: false,
      detectSessionInUrl: false,
      storageKey: recoveryName,
      storage: {
        getItem: (key) => isVerifier(key) ? jar.get(key)?.value ?? null : null,
        setItem: (key, value) => { if (isVerifier(key)) jar.set(key, value, recoveryOptions); },
        removeItem: (key) => { if (isVerifier(key)) jar.set(key, "", { ...recoveryOptions, maxAge: 0 }); },
      },
    },
  });
}

export async function saveRecoveryToken(token: string) {
  (await cookies()).set(recoveryToken, token, {
    ...recoveryOptions,
    maxAge: token ? recoveryOptions.maxAge : 0,
  });
}

export async function recoveryOwner() {
  const token = (await cookies()).get(recoveryToken)?.value;
  const owner = process.env.SHIKI_CAST_OWNER_ID;
  if (!token || !owner || !supabaseAdmin) return null;
  const { data, error } = await authClient().auth.getUser(token);
  return !error && data.user?.id === owner ? { db: supabaseAdmin, id: owner } : null;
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
