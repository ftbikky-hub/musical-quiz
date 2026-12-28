import robotsParser from "robots-parser";
import { categories, searchKey, type Category, type DisplayRule, type Tsum } from "./model.ts";
import type { ImageRecord } from "./images.ts";
import { tsumExclusion } from "./exclusions.ts";
export type SyncRun = {
  id: string; source: string; status: "applied" | "failed"; added: number; changed: number;
  held: number; skipped: number; error: string | null; created_at: string;
};
export type Candidate = {
  row_key: string; status: "added" | "changed" | "held";
  before_value: Tsum | null; after_value: Tsum; reason: string | null;
};
export type Catalog = {
  rows: Tsum[]; runs: SyncRun[]; candidates: Candidate[];
  images?: ImageRecord[];
  native?: {
    latest: import("./sources/types").AcquisitionReport | null;
    traces: { id: string; skill_max: number | null; last_return: string | null; conflicts: string[] }[];
  };
};

export function secureUrl(value: string) {
  try {
    const url = new URL(value);
    return url.protocol === "https:" && !url.username && !url.password && value.length <= 2048 && !/\s/.test(value);
  } catch {
    return false;
  }
}

export function parseCsv(text: string) {
  const records: string[][] = [];
  let record: string[] = [], cell = "", quoted = false;
  for (let i = 0; i < text.length; i++) {
    const char = text[i];
    if (char === '"') {
      if (quoted && text[i + 1] === '"') { cell += '"'; i++; }
      else if (quoted || cell === "") quoted = !quoted;
      else throw new Error("CSVの引用符を確認してください。");
    } else if (!quoted && (char === "," || char === "\n" || char === "\r")) {
      record.push(cell);
      cell = "";
      if (char !== ",") {
        if (char === "\r" && text[i + 1] === "\n") i++;
        if (record.some(Boolean)) records.push(record);
        record = [];
      }
    } else cell += char;
  }
  if (quoted) throw new Error("CSVの引用符が閉じられていません。");
  record.push(cell);
  if (record.some(Boolean)) records.push(record);
  const [columns, ...body] = records;
  const header = columns?.map(key => key.trim());
  if (!header?.length || header.some(key => !key) || new Set(header).size !== header.length) throw new Error("CSVの見出しを確認してください。");
  return body.map(row => {
    if (row.length !== header.length) throw new Error("CSVの列数が見出しと一致しません。");
    return Object.fromEntries(header.map((key, i) => [key.trim(), row[i]]));
  });
}

function nullableText(value: unknown, max: number) {
  if (value == null || value === "") return null;
  if (typeof value !== "string" || value.trim().length > max) throw new Error("文字列の形式または長さを確認してください。");
  return value.trim() || null;
}

function validateRow(row: Record<string, unknown>): Tsum {
  if (!row || typeof row !== "object" || Array.isArray(row)) throw new Error("マスタはオブジェクトの配列で指定してください。");
  const id = nullableText(row.id, 80);
  const name = nullableText(row.name, 120);
  const category = row.category || "unknown";
  if (!id || !/^[a-z0-9][a-z0-9_-]{0,79}$/.test(id) || !name || typeof category !== "string" || !Object.hasOwn(categories, category)) {
    throw new Error("ID、名称または分類を確認してください。");
  }
  const integer = (value: unknown, min: number, max: number) =>
    typeof value === "number" && Number.isInteger(value) && value >= min && value <= max;
  const release = nullableText(row.release_date, 10);
  if (release && (!/^\d{4}-\d\d-\d\d$/.test(release) || !Number.isFinite(Date.parse(release)) ||
    new Date(release).toISOString().slice(0, 10) !== release)) throw new Error("登場日は YYYY-MM-DD で入力してください。");
  const order = row.collection_order == null || row.collection_order === "" ? null : Number(row.collection_order);
  if (order !== null && !integer(order, 1, 2147483647)) throw new Error("図鑑順には正の整数を入力してください。");
  const steps = typeof row.steps === "string" && row.steps ? JSON.parse(row.steps) : row.steps || null;
  if (steps !== null && (!Array.isArray(steps) || steps.length > 12 || steps.some(value => !integer(value, 1, 1000)))) {
    throw new Error("育成段階の必要数は整数配列、未確認は null、SL1がMAXの場合は [] を使います。");
  }
  const rawRule = row.display_rule || null;
  const rule = typeof rawRule === "string" && rawRule.startsWith("[") ? JSON.parse(rawRule) : rawRule;
  if (rule !== null) {
    if (!steps || (Array.isArray(rule)
      ? rule.length !== steps.length || rule.some((step, i) => !Array.isArray(step) || step.length !== steps[i] ||
        step[0] !== 0 || step.some(value => !integer(value, 0, 100)))
      : !["floor", "round", "ceil"].includes(rule))) throw new Error("ゲーム表示の％規則を確認してください。");
  }
  const aliases = typeof row.aliases === "string" ? row.aliases.split("|").map(v => v.trim()).filter(Boolean) : (row.aliases ?? []);
  if (!Array.isArray(aliases) || aliases.length > 40 || aliases.some(value => typeof value !== "string" || !value.trim() || value.length > 120)) {
    throw new Error("別名は文字列の配列で入力してください。");
  }
  for (const label of [name, ...aliases]) {
    const excluded = tsumExclusion(label);
    if (excluded) throw new Error(excluded.reason);
  }
  const source = nullableText(row.source_url, 2048);
  const evidence = nullableText(row.evidence, 2000);
  const image = nullableText(row.image_url, 2048);
  const imageLicense = nullableText(row.image_license, 500);
  if (!source || !secureUrl(source)) throw new Error("確認に使用した HTTPS の出典URLを入力してください。");
  if ((image === null) !== (imageLicense === null) || (image && !secureUrl(image))) {
    throw new Error("画像には HTTPS のURLと利用許諾の根拠が必要です。");
  }
  return { id, name, aliases, category: category as Category, release_date: release, collection_order: order, steps,
    display_rule: rule as DisplayRule | null, source_url: source, evidence, image_url: image, image_license: imageLicense };
}

export function parseCatalog(text: string, format: "json" | "csv") {
  if (new TextEncoder().encode(text).length > 4_000_000) throw new Error("ファイルは4MBまでです。");
  const input = text.replace(/^\uFEFF/, "").trim();
  const records: unknown = format === "csv" ? parseCsv(input) : JSON.parse(input);
  if (!Array.isArray(records) || records.length < 1 || records.length > 3000) throw new Error("1〜3,000件を指定してください。");
  const result = records.map((record, i) => {
    try {
      return validateRow(record);
    } catch (error) {
      throw new Error(`${i + 1}件目 · ${error instanceof Error ? error.message : "データ形式を確認してください。"}`);
    }
  });
  const names = new Set(result.map(row => searchKey(row.name)));
  if (new Set(result.map(row => row.id)).size !== result.length || names.size !== result.length) {
    throw new Error("IDまたは名称が重複しています。");
  }
  return result;
}

async function boundedText(response: Response, maximum: number) {
  const reader = response.body?.getReader();
  if (!reader) throw new Error("配信元からデータを読み取れませんでした。");
  let size = 0, output = "";
  const decoder = new TextDecoder("utf-8", { fatal: true });
  try {
    for (;;) {
      const { value, done } = await reader.read();
      if (done) return output + decoder.decode();
      size += value.byteLength;
      if (size > maximum) throw new Error("配信データが上限サイズを超えました。");
      output += decoder.decode(value, { stream: true });
    }
  } finally {
    await reader.cancel().catch(() => undefined);
  }
}

export async function fetchCatalogFeed(configuredUrl: string) {
  if (!secureUrl(configuredUrl)) throw new Error("HTTPS のマスタ配信URLを設定してください。");
  const url = new URL(configuredUrl);
  const agent = "TSUMCollection/1.0";
  const robotsUrl = new URL("/robots.txt", url);
  const read = (target: URL, accept: string) => fetch(target, {
    headers: { "User-Agent": agent, Accept: accept }, redirect: "error",
    signal: AbortSignal.timeout(12000),
  });
  const robots = await read(robotsUrl, "text/plain");
  if (!robots.ok && robots.status !== 404 && robots.status !== 410) throw new Error(`robots.txt を確認できませんでした (HTTP ${robots.status})。`);
  if (robots.ok && robotsParser(robotsUrl.href, await boundedText(robots, 500000)).isAllowed(url.href, agent) === false) {
    throw new Error("robots.txt により配信URLの取得は許可されていません。");
  }
  const response = await read(url, "application/json");
  if (!response.ok) throw new Error(`配信元から取得できませんでした (HTTP ${response.status})。`);
  const data = JSON.parse(await boundedText(response, 4_000_000));
  if (data?.schema !== 1 || data?.edition !== "JP" || typeof data?.license !== "string" || !data.license.trim() ||
    !secureUrl(data.license_url || "") || !Array.isArray(data.rows)) {
    throw new Error("日本版・配信形式・利用許諾の宣言を確認できませんでした。");
  }
  return parseCatalog(JSON.stringify(data.rows), "json");
}
