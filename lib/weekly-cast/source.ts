import { load, type CheerioAPI } from "cheerio";
import robotsParser from "robots-parser";
import { isoDay, mondayOf, normalizeSheet, shift, sourceUrl } from "./model.ts";

export const INDEX = "https://www.shiki.jp/cast/";
const AGENT = "TheatreNotesCast/1.0";
export type Target = { url: string; kind: "weekly" | "actual" };

export function castDetailTarget(value: string): Target {
  const url = sourceUrl(value);
  const { pathname, search } = new URL(url);
  if (!search && pathname === "/cast/previous") return { kind: "actual", url };
  if (!search && /^\/cast\/weekly\/\d+_(?:\d+|all)$/.test(pathname))
    return { kind: "weekly", url };
  throw new Error(
    "週間公演詳細または前日キャストの公式 URL を指定してください",
  );
}

function castArea($: CheerioAPI, title: string) {
  const main = $("#mainArea");
  const heading = main.children("h1.mainTitle");
  if (
    main.length !== 1 ||
    heading.length !== 1 ||
    heading.text().trim() !== title
  )
    throw new Error("公式キャストページの見出しを確認できません");
  return main;
}

export function discover(html: string): Target[] {
  const $ = load(html);
  const main = castArea($, "週間予定キャスト");
  const list = main.find("#leftcontents > .productionList");
  const items = list.children("ul").children();
  if (list.length !== 1 || !items.length || items.length > 50)
    throw new Error("週間公演一覧の構造を確認できません");

  const weekly = items.toArray().map((item) => {
    const link = $(item).children("a[href]");
    if (!$(item).is("li") || link.length !== 1 || !link.text().trim())
      throw new Error("週間公演リンクを確認できません");
    const url = new URL(link.attr("href")!, INDEX);
    const target = castDetailTarget(url.href);
    if (target.kind !== "weekly" || url.hash)
      throw new Error("週間公演リンクの形式が未対応です");
    return target;
  });
  if (new Set(weekly.map((item) => item.url)).size !== weekly.length)
    throw new Error("週間公演リンクが重複しています");
  const previous = main.find("#leftcontents > #backLink a[href]");
  const url = new URL(previous.attr("href") ?? "", INDEX).href;
  if (previous.length !== 1 || url !== new URL("previous", INDEX).href)
    throw new Error("前日キャストへのリンクを確認できません");
  return [...weekly, { kind: "actual", url }];
}

function productionFromHeading(text: string) {
  const heading = text.trim().match(/^『([^』]+)』(?:\s*（(.+)）)?$/u);
  if (!heading) throw new Error("公演名と劇場名の掲載形式が未対応です");
  const performance = heading[1].trim();
  const location = performance.match(/^(.+)　([^　]+)$/u);
  return {
    performance,
    work: location?.[1].trim() ?? performance,
    city: location?.[2].trim() ?? "",
    theater: heading[2]?.trim() ?? "",
  };
}

function dayFromLabel(value: string, pattern: RegExp) {
  const match = value.normalize("NFKC").trim().match(pattern);
  if (!match) throw new Error("公式の日付表記を確認できません");
  const date =
    match[1] +
    "-" +
    match[2].padStart(2, "0") +
    "-" +
    match[3].padStart(2, "0");
  if (!isoDay(date)) throw new Error("公式の日付が不正です");
  return date;
}

function entriesFromBox($: CheerioAPI, box: ReturnType<CheerioAPI>) {
  const outer = box.children("table");
  const rows = outer.children("tbody").children("tr");
  const castTables = outer.find("table.inTable");
  if (
    box.length !== 1 ||
    outer.length !== 1 ||
    !rows.length ||
    box.find("table").length !== castTables.length + 1
  )
    throw new Error("公演の配役表を確認できません（外表 " + outer.length + "、配役表 " + castTables.length + "、全表 " + box.find("table").length + "）");

  const lines = (cell: ReturnType<CheerioAPI>) => {
    const copy = cell.clone();
    if (copy.find("script,style,table").length)
      throw new Error("配役セルの形式が未対応です");
    copy.find("br").replaceWith("\u2028");
    return copy
      .text()
      .split("\u2028")
      .map((line) => line.trim())
      .filter(Boolean);
  };
  const entry = (line: string, category: string, role: string) => {
    if (role && /^未定(?:\s*[（(][\s\S]*[）)])?$/u.test(line))
      return { category, role, actor: "", raw: line };
    const fields = line.match(/^([^（(）)]+?)(?:\s*([（(][\s\S]*[）)]))?$/u);
    if (
      !fields ||
      !fields[1].trim() ||
      /^(?:[-―—－]+|未定|休演|調整中)$/.test(fields[1].trim())
    )
      throw new Error("出演者名を確認できません");
    return {
      category,
      role,
      actor: fields[1].trim().replace(/\s+/gu, " "),
      raw: fields[2] ?? "",
    };
  };
  const entries = [];
  const parseRoleTable = (table: ReturnType<CheerioAPI>) => {
    let currentRole = "";
    for (const row of table.children("tbody").children("tr")) {
      const cells = $(row).children();
      // The source uses an extra opening <tr> where a closing tag belongs.
      if (!cells.length && !$(row).text().trim()) continue;
      if (
        cells.length !== 2 ||
        !cells.eq(0).is("td.top") ||
        !cells.eq(1).is("td") ||
        cells.is("[colspan],[rowspan]") ||
        cells.eq(0).children().length
      )
        throw new Error("役と出演者の行構造が未対応です");
      const names = lines(cells.eq(1));
      if (!names.length) throw new Error("配役に空欄があります");
      const role = cells.eq(0).text().trim();
      if (role) currentRole = role;
      for (const name of names)
        entries.push(entry(name, "主要キャスト", currentRole));
    }
  };
  for (const row of rows) {
    const cells = $(row).children();
    if (!cells.length || cells.not("td").length)
      throw new Error("出演者区分の行構造が未対応です");
    const nestedTables = $(row).find("table.inTable");
    if (nestedTables.length) {
      // Accept more than one role table in the same row, but never silently
      // discard date/session labels or a mixed performer category beside it.
      const remainder = $(row).clone();
      remainder.find("table.inTable").remove();
      if(remainder.text().trim() || remainder.find("table").length)
        throw new Error("配役表の周辺に未対応の出演日・区分があります");
      for (const table of nestedTables) parseRoleTable($(table));
      continue;
    }
    const cellLines = cells
      .toArray()
      .map((cell) => ({ cell: $(cell), names: lines($(cell)) }));
    if (
      cellLines.every(({ names }) => !names.length) &&
      $(row).find("hr").length
    )
      continue;
    for (const { cell, names } of cellLines) {
      const [label, ...actors] = names;
      const category = label?.match(/^【([^】]+)】$/u)?.[1];
      if (!category || !actors.length)
        throw new Error("出演者区分または出演者を確認できません");
      for (const name of actors) entries.push(entry(name, category, ""));
    }
  }
  if (!entries.length) throw new Error("主要キャストを確認できません");
  return entries;
}

export function parseCastPage(html: string, target: Target) {
  const $ = load(html);
  if (target.kind === "weekly") {
    const main = castArea($, "週間予定キャスト");
    const content = main.children("#leftcontents");
    const heading = content.children("h2");
    const titleBox = heading.next(".titleBox020");
    const updatedRaw = titleBox.children(".date").text().trim();
    const periodRaw = titleBox.children(".articletit").text().trim();
    const box = titleBox.next(".generalFormTable");
    if (
      heading.length !== 1 ||
      main.find(".generalFormTable").length !== 1 ||
      periodRaw !== "今週のキャスト情報" ||
      titleBox.children(".date").length !== 1
    )
      throw new Error("週間詳細の掲載形式が未対応です");
    const updated = dayFromLabel(
      updatedRaw,
      /^\((\d{4})\/(\d{1,2})\/(\d{1,2})\s*更新\)$/u,
    );
    // The official update date anchors the published week, including the
    // previous week's listing before the Monday rollover.
    const starts = mondayOf(updated);
    return [
      normalizeSheet({
        ...target,
        ...productionFromHeading(heading.text()),
        starts,
        ends: shift(starts, 6),
        periodRaw,
        updatedRaw,
        entries: entriesFromBox($, box),
      }),
    ];
  }

  const main = castArea($, "前日キャスト");
  const dateBox = main.children(".titleBox");
  const periodRaw = dateBox.children("h2.articletit").text().trim();
  const updatedRaw = dateBox.children(".date").text().trim();
  const day = dayFromLabel(
    periodRaw,
    /^(\d{4})年(\d{1,2})月(\d{1,2})日の出演者$/u,
  );
  const updated = dayFromLabel(updatedRaw, /^(\d{4})-(\d{1,2})-(\d{1,2})$/u);
  if (updated <= day)
    throw new Error("前日キャストの更新日と公演日が一致しません");
  const headingList = main.children("h3");
  const expected = main
    .children(".opusLink")
    .find('a[href^="#"]')
    .toArray()
    .map((link) => $(link).attr("href")!.slice(1));
  const names = headingList
    .toArray()
    .map((heading) => $(heading).prev("a[name]").attr("name"));
  if (
    !expected.length ||
    dateBox.length !== 1 ||
    dateBox.find(".date,h2.articletit").length !== 2 ||
    main.find(".generalFormTable").length !== headingList.length ||
    expected.length !== names.length ||
    new Set(expected).size !== expected.length ||
    expected.some(
      (key, index) => !/^\d+_\d+_\d+$/.test(key) || key !== names[index],
    )
  )
    throw new Error("前日キャストの目次と公演詳細が一致しません");

  const sheets = headingList.toArray().map((heading) => {
    try { return normalizeSheet({
      ...target,
      ...productionFromHeading($(heading).text()),
      starts: day,
      ends: day,
      periodRaw,
      updatedRaw,
      entries: entriesFromBox($, $(heading).next(".generalFormTable")),
    }); } catch(error) { throw new Error($(heading).text().trim()+": "+(error instanceof Error ? error.message : "配役解析失敗")); }
  });
  if (new Set(sheets.map((sheet) => sheet.performance)).size !== sheets.length)
    throw new Error("同一公演に複数の前日配役表があります");
  return sheets;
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
  const robotsText = await readPage(robotsUrl, observeRobots);
  if (robotsText.trimStart().startsWith("<"))
    throw new Error("robots.txt の本文を確認できません");
  const rules = robotsParser(robotsUrl, robotsText);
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
