import { readFile, writeFile, appendFile, mkdir, stat } from "node:fs/promises";
import { createHash } from "node:crypto";
import { join } from "node:path";
import { makeFetcher } from "../lib/tsum-collection/sources/acquire.ts";
import { parseArgs } from "node:util";
import { createClient } from "@supabase/supabase-js";
import { runNativeCatalog } from "../lib/tsum-collection/sources/run.ts";

const { values } = parseArgs({ options: {
  mode: { type: "string", default: "daily" }, policy: { type: "string" },
  output: { type: "string" }, cache: { type: "string" }, "dry-run": { type: "boolean" }, "report-only": { type: "boolean" },
  "detail-limit": { type: "string" }, "image-limit": { type: "string" },
} });
const mode = values.mode;
if (!["daily", "bootstrap", "images"].includes(mode)) throw new Error("取得モードは daily / bootstrap / images を指定してください。");
const databaseUrl = process.env.TSUM_SUPABASE_URL || process.env.NEXT_PUBLIC_SUPABASE_URL;
const key = process.env.TSUM_SUPABASE_SERVICE_ROLE_KEY || process.env.SUPABASE_SERVICE_ROLE_KEY;
if (!values["dry-run"] && !values["report-only"] && (!databaseUrl || !key)) throw new Error("ツムツム用Supabase接続を確認してください。");
const db = values["dry-run"] || values["report-only"] ? null : createClient(databaseUrl, key, { auth: { persistSession: false, autoRefreshToken: false } });
const policy = values.policy ? await readFile(values.policy, "utf8") : process.env.TSUM_SOURCE_POLICY || await readFile(
  new URL("../data/tsum-public-sources.json", import.meta.url), "utf8");
const limit = (value, fallback, maximum) => {
  if (value === undefined) return fallback;
  const n = Number(value);
  if (!/^\d+$/.test(value) || !Number.isInteger(n) || n > maximum) throw new Error("取得上限の引数を確認してください。");
  return n;
};
let fetcher;
if (values.cache) {
  const folder = values.cache;
  await mkdir(folder, { recursive: true });
  const remote = makeFetcher();
  fetcher = { ...remote, async page(url) {
    const path = join(folder, createHash("sha256").update(url.href).digest("hex") + ".html");
    const info = await stat(path).catch(() => null);
    if (info && Date.now() - info.mtimeMs < 24 * 60 * 60 * 1000) return readFile(path, "utf8");
    const html = await remote.page(url);
    await writeFile(path, html, { mode: 0o600 });
    return html;
  } };
}
const { report, entries } = await runNativeCatalog({ mode, db, policy, fetcher,
  detailLimit: limit(values["detail-limit"], mode === "bootstrap" ? 30 : 10, 800),
  imageLimit: limit(values["image-limit"], mode === "images" ? 850 : mode === "bootstrap" ? 40 : 12, 1000) });
console.log(JSON.stringify(report, null, 2));
if (values.output) await writeFile(values.output, JSON.stringify({ report, entries }, null, 2) + "\n");
if (process.env.GITHUB_STEP_SUMMARY) {
  await appendFile(process.env.GITHUB_STEP_SUMMARY, [
    "## ツムマスタ同期", "",
    `実行 ${report.id} ／ ${report.status}`,
    `登録 ${report.coverage.count} 件、追加 ${report.additions} 件、変更 ${report.changes} 件、復活検出 ${report.returns} 件、確認待ち ${report.discrepancyCount + report.held} 件`,
    `画像登録 ${report.coverage.images} 件、今回保存 ${report.imageSync?.stored ?? 0} 件、取得失敗 ${report.imageSync?.failed ?? 0} 件`,
    ...report.sources.map(source => `- ${source.id} · ${source.status} · ${source.pages} ページ ／ ${source.count} 件`), "",
  ].join("\n"));
}
if (report.status !== "success" && !values["report-only"]) process.exitCode = 1;
