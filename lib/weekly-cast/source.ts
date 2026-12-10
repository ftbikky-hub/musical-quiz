import { load } from "cheerio";
import robotsParser from "robots-parser";
import { isoDay, normalizeSheet, sourceUrl } from "./model.ts";

export const INDEX = "https://www.shiki.jp/cast/";
const AGENT = "TheatreNotesCast/1.0";
type Kind = "weekly" | "actual";
export type Target = { url: string; kind: Kind };
const compact = (s: string) => s.replace(/\s/g, "");
function kindOf(s: string): Kind | undefined {
  if (/前日.*キャスト/.test(s)) return "actual";
  if (/週間.*キャスト/.test(s)) return "weekly";
}
export function discover(html: string): Target[] {
  const $ = load(html),
    found = new Map<string, Target>();
  const main = $("main").length ? $("main") : $("body");
  let section: Kind | undefined;
  for (const node of main.find("h1,h2,h3,a[href]")) {
    const el = $(node),
      label = compact(el.text());
    if (!el.is("a")) {
      const kind = kindOf(label);
      if (kind || el.is("h1,h2")) section = kind;
      continue;
    }
    const href = new URL(el.attr("href")!, INDEX);
    if (
      href.origin !== new URL(INDEX).origin ||
      !href.pathname.startsWith("/cast/") ||
      href.hash ||
      href.href === INDEX
    )
      continue;
    const kind = kindOf(label) ?? section;
    if (!kind) throw new Error("一覧の情報種別を判定できません");
    const url = sourceUrl(href.href);
    if (found.has(url) && found.get(url)?.kind !== kind)
      throw new Error("一覧のリンク種別が一致しません");
    found.set(url, { url, kind });
  }
  if (!Array.from(found.values()).some((x) => x.kind === "weekly"))
    throw new Error("週間公演リンクを確認できません");
  return [...found.values()];
}

// Semantic adapter. Reject unrecognised layouts instead of interpreting a partial page as removals.
export function parseDetail(html: string, target: Target) {
  const $ = load(html),
    main = $("main").length ? $("main") : $("body");
  const remainder = main.clone();
  remainder.find("table,dl,h1,h2,h3,nav,footer,script,style").remove();
  if (compact(remainder.text()))
    throw new Error("配役表の外に未対応の記載があります");
  const metadata = new Map<string, string>();
  const knownFields = new Set([
    "対象週",
    "公演日",
    "作品名",
    "公演名",
    "開催地",
    "劇場名",
    "更新日",
  ]);
  main.find("dt").each((_, n) => {
    const next = $(n).next("dd");
    const field = compact($(n).text());
    if (!next.length || !knownFields.has(field) || metadata.has(field))
      throw new Error("公演情報の掲載形式が未対応です");
    metadata.set(field, next.text().trim());
  });
  const rawPeriod =
    metadata.get(target.kind === "weekly" ? "対象週" : "公演日") ?? "";
  const period = rawPeriod
    .normalize("NFKC")
    .match(
      /^(\d{4})[年/-](\d{1,2})[月/-](\d{1,2})日?(?:\s*[〜~～]\s*(?:(\d{4})[年/-])?(\d{1,2})[月/-](\d{1,2})日?)?$/,
    );
  if (!period || (target.kind === "weekly") !== !!period[6])
    throw new Error("対象期間の掲載表記を判定できません");
  const iso = (y: string, m: string, d: string) =>
    [y, m.padStart(2, "0"), d.padStart(2, "0")].join("-");
  const starts = iso(period[1], period[2], period[3]),
    ends = period[6]
      ? iso(period[4] || period[1], period[5], period[6])
      : starts;
  if (!isoDay(starts) || !isoDay(ends)) throw new Error("掲載日付が不正です");
  const entries = [];
  for (const table of main.find("table")) {
    const rows = $(table).find("tr").toArray();
    const columns = $(rows.shift())
      .children("th")
      .map((_, n) => compact($(n).text()))
      .get();
    const category = columns.indexOf("出演者区分"),
      role = columns.indexOf("役名"),
      actor = columns.indexOf("俳優名");
    const date = columns.indexOf("出演予定日");
    if (
      new Set(columns).size !== columns.length ||
      actor < 0 ||
      category < 0 ||
      !rows.length ||
      columns.some(
        (c) => !["役名", "出演者区分", "俳優名", "出演予定日"].includes(c),
      )
    )
      throw new Error("配役表の列構成が未対応です");
    for (const row of rows) {
      const cells = $(row).children("td,th");
      if (
        cells.length !== columns.length ||
        cells.find("br").length ||
        cells.filter("[colspan],[rowspan]").length
      )
        throw new Error("結合セル・複数行の割り当てを確認してください");
      const name = cells.eq(actor).text().trim();
      if (/[、,／/\n]/.test(name))
        throw new Error("複数俳優の行を確認してください");
      entries.push({
        category: cells.eq(category).text(),
        role: role < 0 ? "" : cells.eq(role).text(),
        actor: name,
        raw: date < 0 ? "" : cells.eq(date).text(),
      });
    }
  }
  return normalizeSheet({
    kind: target.kind,
    starts,
    ends,
    periodRaw: rawPeriod,
    work: metadata.get("作品名"),
    performance: metadata.get("公演名"),
    city: metadata.get("開催地"),
    theater: metadata.get("劇場名"),
    updatedRaw: metadata.get("更新日"),
    url: target.url,
    entries,
  });
}

type ObserveResponse = (status: number, contentType: string) => void;

async function readPage(url: string, observe?: ObserveResponse) {
  const r = await fetch(url, {
    headers: { "User-Agent": AGENT },
    redirect: "manual",
    signal: AbortSignal.timeout(12000),
    cache: "no-store",
  });
  observe?.(r.status, r.headers.get("content-type") ?? "");
  if (!r.ok || !r.body) throw new Error("公式サイト HTTP " + r.status);
  const reader = r.body.getReader(),
    chunks: Uint8Array[] = [];
  let size = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.byteLength;
    if (size > 2_000_000) {
      await reader.cancel();
      throw new Error("ページサイズが上限を超えました");
    }
    chunks.push(value);
  }
  const bytes = Buffer.concat(chunks);
  const encoding =
    (
      r.headers.get("content-type") +
      " " +
      bytes.subarray(0, 1600).toString("ascii")
    ).match(/charset\s*=\s*["']?([\w-]+)/i)?.[1] || "utf-8";
  return new TextDecoder(encoding, { fatal: true }).decode(bytes);
}
export async function officialReader() {
  if (process.env.SHIKI_CAST_SOURCE_REVIEWED !== "true")
    throw new Error(
      "公式サイトの利用条件・構造が未確認です。手動取り込みをご利用ください",
    );
  return createRobotsReader();
}

// Keep this client shared by the gated production crawler and connection diagnostics.
export async function createRobotsReader(observeRobots?: ObserveResponse) {
  const robotsUrl = new URL("/robots.txt", INDEX).href;
  const rules = robotsParser(
    robotsUrl,
    await readPage(robotsUrl, observeRobots),
  );
  const delay = Math.max(1500, (rules.getCrawlDelay(AGENT) ?? 0) * 1000);
  if (delay > 15000)
    throw new Error("指定されたアクセス間隔では実行できません");
  return async (url: string, observe?: ObserveResponse) => {
    const canonicalUrl = sourceUrl(url);
    if (rules.isAllowed(canonicalUrl, AGENT) !== true)
      throw new Error("robots.txt の取得条件を満たしていません");
    await new Promise((resolve) => setTimeout(resolve, delay));
    return readPage(canonicalUrl, observe);
  };
}
