"use server";

import { redirect } from "next/navigation";
import { authClient, ownerDatabase, readDatabase, recoveryClient, recoveryOwner, recoveryUrl, saveRecoveryToken, setSession } from "@/lib/weekly-cast/owner";
import { runCast } from "@/lib/weekly-cast/run";

const home = "/cast/weekly";
const admin = home + "?tab=admin";
const alerts = home + "?tab=alerts";
function reportTo(path: string, message: string): never {
  redirect(path + (path.includes("?") ? "&" : "?") + "message=" + encodeURIComponent(message));
}
function report(message: string): never {
  reportTo(admin, message);
}
export async function signIn(form: FormData) {
  const tab = String(form.get("tab") ?? "");
  const target = new URLSearchParams();
  if (["alerts", "admin", "favorites"].includes(tab)) target.set("tab", tab);
  const notice = String(form.get("notice") ?? "");
  if (tab === "alerts" && /^[a-f0-9-]{36}$/i.test(notice)) target.set("notice", notice);
  if (tab === "alerts" && form.get("settings") === "1") target.set("settings", "1");
  const destination = home + (target.size ? "?" + target : "");
  const failed = (status: string) => redirect(destination + (target.size ? "&" : "?") + "login=" + status);
  if (!process.env.SHIKI_CAST_OWNER_ID) return failed("setup");
  const { data, error } = await authClient().auth.signInWithPassword({
    email: String(form.get("email")),
    password: String(form.get("password")),
  });
  if (
    error ||
    data.user?.id !== process.env.SHIKI_CAST_OWNER_ID ||
    !data.session
  )
    return failed("failed");
  await setSession(data.session.access_token, data.session.expires_in);
  redirect(destination);
}

export async function markCastAlert(form: FormData) {
  const db = await requireOwner();
  const notice = String(form.get("notice") ?? "");
  if (!/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(notice))
    redirect(home + "?tab=alerts");
  const read = form.get("read") === "yes";
  let update = db.from("wc_alerts").update({ read_at: read ? new Date().toISOString() : null }).eq("id", notice);
  if (read) update = update.is("read_at", null);
  const { error } = await update;
  const path = home + "?tab=alerts&notice=" + notice;
  if (error) reportTo(path, "確認状態を保存できませんでした");
  redirect(path);
}
export async function signOut() {
  await setSession("", 0);
  redirect(home);
}

export async function requestOwnerRecovery(form: FormData) {
  const email = String(form.get("email") ?? "").trim().toLowerCase();
  const db = readDatabase();
  const owner = process.env.SHIKI_CAST_OWNER_ID;
  if (!db || !owner) redirect(alerts + "&recovery=error");
  const { data, error } = await db.auth.admin.getUserById(owner);
  if (error) redirect(alerts + "&recovery=error");
  if (email && data.user?.email?.toLowerCase() === email) {
    const sent = await (await recoveryClient()).auth.resetPasswordForEmail(email, { redirectTo: recoveryUrl });
    if (sent.error) redirect(alerts + "&recovery=error");
  }
  redirect(alerts + "&recovery=sent");
}

export async function setOwnerPassword(form: FormData) {
  const recovery = await recoveryOwner();
  if (!recovery) redirect(alerts + "&recovery=expired");
  const password = String(form.get("password") ?? "");
  if (password.length < 12 || Buffer.byteLength(password, "utf8") > 72)
    redirect(alerts + "&recovery=password-invalid");
  const { error } = await recovery.db.auth.admin.updateUserById(recovery.id, { password });
  if (error) redirect(alerts + "&recovery=password-error");
  await saveRecoveryToken("");
  redirect(alerts + "&recovery=done");
}
async function requireOwner() {
  const db = await ownerDatabase();
  if (!db) redirect(home);
  return db;
}
export async function importCast(form: FormData) {
  const db = await requireOwner();
  if (form.get("complete") !== "on")
    report("対象公演の全配役を確認してください");
  const file = form.get("sheet");
  if (!(file instanceof File) || file.size === 0 || file.size > 500000)
    report("500 KB 以下の公演 HTML または JSON を選択してください");
  let contents: string;
  try {
    contents = new TextDecoder("utf-8", { fatal: true }).decode(
      await file.arrayBuffer(),
    );
  } catch {
    report("ファイルを UTF-8 で読み取れません");
  }
  const url = String(form.get("source") ?? "").trim();
  if (url.length > 400) report("公式 URL を確認してください");
  try {
    await runCast(
      db,
      "import",
      /\.html?$/i.test(file.name) ? { html: contents, url } : contents,
    );
  } catch (e) {
    report(e instanceof Error ? e.message : "取り込みに失敗しました");
  }
  report("取り込みが完了しました");
}
export async function fetchCast() {
  const db = await requireOwner();
  if (process.env.SHIKI_CAST_SOURCE_REVIEWED !== "true")
    report(
      "公式ページの利用条件と構造を確認するまで、手動取り込みをご利用ください",
    );
  try {
    await runCast(db, "manual");
  } catch (e) {
    report(e instanceof Error ? e.message : "取得に失敗しました");
  }
  report("取得が完了しました");
}
export async function toggleSchedule(form: FormData) {
  const db = await requireOwner();
  const enabled = form.get("enable") === "on";
  if (enabled && process.env.SHIKI_CAST_SOURCE_REVIEWED !== "true")
    report("利用条件と構造の確認が必要です");
  const { error } = await db
    .from("wc_settings")
    .update({ enabled })
    .eq("singleton", true);
  report(error ? "設定を保存できません" : "設定を保存しました");
}

export async function addFavorite(form: FormData) {
  const db = await requireOwner();
  const actor = String(form.get("actor") ?? "").trim();
  if (!actor || actor.length > 200) reportTo(home + "?tab=favorites", "俳優名を確認してください");
  const { error } = await db.from("wc_favorites").insert({ actor });
  reportTo(
    home + "?tab=favorites",
    error && error.code !== "23505" ? "お気に入りを保存できません" : `${actor}をお気に入りに登録しました`,
  );
}

export async function removeFavorite(form: FormData) {
  const db = await requireOwner();
  const actor = String(form.get("actor") ?? "").trim();
  if (!actor || actor.length > 200) reportTo(home + "?tab=favorites", "俳優名を確認してください");
  const { error } = await db.from("wc_favorites").delete().eq("actor", actor);
  reportTo(home + "?tab=favorites", error ? "お気に入りを解除できません" : `${actor}をお気に入りから解除しました`);
}

export async function markFavoriteNotificationsRead() {
  const db = await requireOwner();
  const { error } = await db
    .from("wc_notifications")
    .update({ read_at: new Date().toISOString() })
    .is("read_at", null);
  reportTo(home + "?tab=favorites", error ? "通知を更新できません" : "未確認の変更を確認済みにしました");
}
