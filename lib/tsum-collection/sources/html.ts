import { load, type CheerioAPI } from "cheerio";
import type { AnyNode } from "domhandler";
import { type Category } from "../model.ts";
import type { Claim, Source } from "./types.ts";

const clean = (value: string) => value.normalize("NFC").replace(/[\s\u200b]+/g, " ").trim();
function baseKey(value: string) {
  return value.normalize("NFKC").toLowerCase()
    .replace(/[ァ-ヶ]/g, char => String.fromCharCode(char.charCodeAt(0) - 0x60))
    .replace(/[\s・]/g, "").replace(/[〈《<]/g, "(").replace(/[〉》>]/g, ")")
    .replace(/\+\(ぷらす\)$/, "+");
}
const editorialAliases = new Map([
  [baseKey("ナイトメアー・ビフォア・クリスマス〈セット〉"), baseKey("ナイトメアー〈セット〉")],
  [baseKey("野獣（ビースト）"), baseKey("野獣")],
  [baseKey("エルネスト・デラクルス"), baseKey("デラクルス")],
  [baseKey("ベルウェザー副市長"), baseKey("ベルウェザー")],
  [baseKey("スミー"), baseKey("スミ―")],
  [baseKey("オビワン・ケノービ"), baseKey("オビ＝ワン・ケノービ")],
  [baseKey("インディー・ジョーンズ"), baseKey("インディ・ジョーンズ")],
  [baseKey("セベク・ジグボルト"), baseKey("セベク・ジルボルト")],
  [baseKey("トレイ・クレーバー"), baseKey("トレイ・クローバー")],
  [baseKey("ライトニング・マックィーン＋"), baseKey("ライトニング・マックイーン＋")],
  [baseKey("江戸川コナン＋"), baseKey("コナン＋")],
]);
export function identityKey(value: string) {
  const normalized = baseKey(value);
  return editorialAliases.get(normalized) ?? normalized;
}
const key = (value: string) => clean(value).normalize("NFKC").replace(/\s/g, "");

const labels = {
  name: ["ツム名", "ツム", "キャラクター名", "名称"],
  date: ["初登場日", "初登場", "実装日", "リリース日", "登場日(初回)", "配信開始日", "追加日"],
  category: ["入手区分", "分類", "入手方法", "種類", "常駐・限定"],
  max: ["スキル上限", "最大スキルレベル", "スキル最大レベル", "最大SL"],
  steps: ["スキルアップ必要体数", "スキルレベルアップ必要体数", "育成必要体数", "スキル段階ごとの必要体数"],
  order: ["図鑑順", "コレクション順"],
  event: ["区分", "登場区分", "種類"],
  availability: ["提供開始日", "開催開始日", "再登場日", "復活日", "再登場", "登場日"],
};

export function parseDate(value: string) {
  const match = /^(\d{4})(?:年|[./-])(\d{1,2})(?:月|[./-])(\d{1,2})(?:日(?=\s|$|[(（]|\d{1,2}:)|(?=\s|$|[(（]))/.exec(value.normalize("NFKC").trim());
  if (!match) return null;
  const date = `${match[1]}-${match[2].padStart(2, "0")}-${match[3].padStart(2, "0")}`;
  const parsed = new Date(date);
  return Number.isFinite(parsed.valueOf()) && parsed.toISOString().slice(0, 10) === date ? date : null;
}

function int(value: string, max: number) {
  const match = /^(?:SL\s*)?(\d{1,6})(?:\s*(?:体|個))?$/i.exec(value.normalize("NFKC").trim());
  const n = match ? Number(match[1]) : 0;
  return n > 0 && n <= max ? n : null;
}

function classify(value: string): Category {
  switch (key(value)) {
    case "常駐":
    case "通常プレミアム常駐":
    case "常駐ツム": return "permanent";
    case "限定":
    case "期間限定":
    case "限定ツム":
    case "期間限定ツム": return "limited";
    case "プレミアムBOX+":
    case "プレミアムBOX+常駐": return "plus";
    case "ハピネス":
    case "ハピネスBOX": return "happiness";
    case "配布":
    case "報酬":
    case "イベント報酬":
    case "配布・報酬": return "reward";
    default: return "unknown";
  }
}

function validName(value: string) {
  return value.length >= 2 && value.length <= 100 && (/[\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Han}]/u.test(value) || /^(?:Disney100 )?[A-Z][A-Z0-9]*-[A-Z0-9]+$/.test(value)) &&
    !/[<>\r\n。！？!?]/.test(value) && !/ツム一覧|の評価|の使い方|新ツム|復活|詳細|すべてのツム/.test(value);
}

function sameSiteLink(raw: string | undefined, page: URL, path?: string) {
  if (!raw) return null;
  try {
    const url = new URL(raw, page);
    if (url.origin !== page.origin || url.username || url.password || (path && !url.pathname.startsWith(path))) return null;
    url.hash = "";
    return url.href;
  } catch { return null; }
}

function segmentedSteps(value: string, max: number | null) {
  if (!value || max === null) return null;
  if (max === 1 && /^(不要|なし|—|－)$/.test(value)) return [];
  const values = value.normalize("NFKC").split(/[、,\/→]/).map(part => int(part, 1000));
  return values.length === max - 1 && values.every(n => n !== null) ? values as number[] : null;
}

function makeClaim(source: Source, page: URL, name: string, values: Map<string, string>, detail: string | null,
  event: Claim["event"] = "catalog", steps?: number[] | null): Claim {
  const find = (keys: string[]) => keys.map(label => values.get(key(label))).find(Boolean) ?? "";
  const level = int(find(labels.max), 13);
  return { name, publisher: source.publisher, source: source.id, authority: source.authority, url: page.href, event,
    date: parseDate(find(labels.date) || (event !== "catalog" ? find(labels.availability) : "")),
    category: classify(find(labels.category)), steps: steps ?? segmentedSteps(find(labels.steps), level), level,
    collectionOrder: int(find(labels.order), 100000), detail };
}

function transitionTable($: CheerioAPI, tables: AnyNode[], max: number | null) {
  if (max === null || max < 2) return null;
  for (const table of tables) {
    const values = new Map<number, number>();
    const rows = $(table).find("tr").toArray();
    const material = clean($(table).find("caption").first().text() + " " + $(rows[0]).text());
    if (!/スキル(?:レベル)?アップ|必要体数|スキルMAXまでに必要なツム数|スキルレベル\s*必要枚数/i.test(material) || /発動/.test(material)) continue;
    for (const row of rows) {
      const cells = $(row).children("th,td").toArray().map(node => clean($(node).text()).normalize("NFKC"));
      const span = /^(?:SL|スキル(?:レベル)?)?\s*(\d+)\s*(?:→|から|[-~])\s*(?:SL|スキル(?:レベル)?)?\s*(\d+)\s*$/.exec(cells[0] || "");
      const n = int((cells[1] || "").replace(/枚$/, ""), 1000);
      if (!span || n === null) continue;
      const from = Number(span[1]);
      const to = Number(span[2]);
      if (to === from + 1 && from < max && from > 0 && !values.has(from)) values.set(from, n);
      else if (values.has(from)) { values.clear(); break; }
    }
    if (values.size === max - 1) {
      const result = Array.from({ length: max - 1 }, (_, i) => values.get(i + 1)!);
      const total = /合計\s*(\d+)/.exec(material);
      if (!total || Number(total[1]) === 1 + result.reduce((sum, n) => sum + n, 0)) return result;
    }
  }
  return null;
}

function tabular($: CheerioAPI, scope: string, source: Source, page: URL) {
  const claims: Claim[] = [];
  const tables = $(scope).find("table").toArray();
  for (const table of tables) {
    const rows = $(table).find("tr").toArray();
    for (const [index, header] of rows.entries()) {
      if (index > 3) break;
      const headers = $(header).children("th,td").toArray().map(cell => key($(cell).text()));
      const nameColumn = headers.findIndex(label => labels.name.map(key).includes(label));
      if (nameColumn === -1 || headers.length < 2) continue;
      for (const row of rows.slice(index + 1)) {
        const cells = $(row).children("th,td").toArray();
        if (cells.length !== headers.length || cells.some(cell => Number($(cell).attr("colspan") ?? 1) > 1)) continue;
        const values = new Map(headers.map((heading, column) => [heading, clean($(cells[column]).text())]));
        const name = clean($(cells[nameColumn]).text());
        if (!validName(name)) continue;
        const eventLabel = labels.event.map(label => values.get(key(label))).find(Boolean) ?? "";
        const event = /^(新ツム|初登場|新登場)$/.test(eventLabel) ? "debut" :
          /^(復活|再登場|復刻)$/.test(eventLabel) ? "return" : "catalog";
        if (source.kind === "announcements" && event === "catalog") continue;
        const detail = sameSiteLink($(cells[nameColumn]).find("a[href]").first().attr("href"), page, source.itemPath);
        claims.push(makeClaim(source, page, name, values, detail, event));
      }
      break;
    }
  }
  return { claims, tables };
}

function announcementNames($: CheerioAPI, scope: string, source: Source, page: URL) {
  const claims: Claim[] = [];
  const allowed = /^(?:【[^】]{1,20}】\s*)?(新ツム|初登場|新登場|復活ツム|再登場ツム)\s*([:：]?)\s*(.*)$/;
  $(scope).find("h2,h3,h4,p,li,strong").each((_, node) => {
    const line = clean($(node).text());
    if (line.length > 230) return;
    const match = allowed.exec(line);
    if (!match || /^(情報|登場|を|が|の|追加)/.test(match[3])) return;
    const names = Array.from(match[3].matchAll(/[「『]([^」』]+)[」』]/g)).map(result => clean(result[1]));
    const designated = names.length ? names : match[3].split(/[、,]/).map(clean).filter(Boolean);
    if (!names.length && !match[2]) return;
    const event = /復活|再登場/.test(match[1]) ? "return" : "debut";
    for (const name of designated.filter(validName)) {
      claims.push(makeClaim(source, page, name, new Map(), null, event));
    }
  });
  return claims;
}

const namedVariants: Record<string, string> = {
  "/tsum/sulley/": "サリー（モンスターズ・インク）",
  "/tsum/sallynbc/": "サリー（ナイトメア）",
  "/tsum/maui/": "マウイ（Maui）",
  "/tsum/maui2/": "マウイ（Master Shape-Shifter Maui）",
};

const guideNames: Record<string, string> = {
  "/2486.html": "クリスマスミッキー",
  "/2559.html": "クリスマスプルート",
  "/2620.html": "ピート",
  "/2801.html": "リトル・グリーン・メン",
  "/8730.html": "ほねほねプルート",
  "/32299.html": "マウイ（Maui）",
  "/202713.html": "ジム・ホーキンス",
  "/1603.html": "サリー（ナイトメア）",
  "/183974.html": "グーフィー＋",
  "/202710.html": "マウイ（Master Shape-Shifter Maui）",
};

// These entries are still in the guide's historical permanent list. The linked
// individual pages document withdrawal from the ordinary BOX and later reruns.
const retiredPremium = new Set(["/998.html", "/1603.html", "/218.html", "/2787.html"]);

function japaneseRows($: CheerioAPI, page: URL, scope: string) {
  const rows: { name: string; detail: string; collectionOrder: number | null; image: string | null }[] = [];
  $(scope).find("a.trow-link[href]").each((_, node) => {
    // This Japanese listing uses the Japan badge for domestic and shared releases.
    // A changed icon or a link outside the Japanese catalog is left for review.
    if (!$(node).find('.vers svg circle[fill="#e4002b"]').length) return;
    const detail = sameSiteLink($(node).attr("href"), page, "/tsum/");
    const name = detail && namedVariants[new URL(detail).pathname] || clean($(node).find(".trow-name strong").first().text());
    const order = /^No\.(\d+)$/.exec(key($(node).find(".trow-no").text()));
    if (!detail || !validName(name)) return;
    const slug = /^\/tsum\/([a-z0-9_-]+)\/$/.exec(new URL(detail).pathname)?.[1];
    const src = sameSiteLink($(node).find("img[src]").first().attr("src"), page);
    const image = slug && src === new URL(`/media/${slug}/thumb.webp`, page).href ? src : null;
    rows.push({ name, detail, collectionOrder: order ? Number(order[1]) : null, image });
  });
  return rows;
}

export function parseJapaneseImageIndex(html: string, page: URL) {
  return japaneseRows(load(html), page, "main");
}

function japaneseIndex($: CheerioAPI, source: Source, page: URL, scope: string) {
  return japaneseRows($, page, scope).map(({ name, detail, collectionOrder }) =>
    ({ ...makeClaim(source, page, name, new Map(), detail), collectionOrder }));
}

function japaneseDetail($: CheerioAPI, source: Source, page: URL, scope: string) {
  const name = namedVariants[page.pathname] || clean($(scope).find("h1").first().text());
  const region = $(scope).find("dt").filter((_, e) => key($(e).text()) === "配信").first().next("dd").text();
  if (!validName(name) || !region.includes("日本版")) return [];
  const table = $(scope).find("table").filter((_, e) => key($(e).find("tr").first().children().first().text()) === "スキルLv").first();
  const values = table.find("tbody tr").map((_, tr) => int($(tr).children().first().text(), 13)).get();
  const max = values.length && values.every((value, i) => value === i + 1) ? values.length : null;
  return [{ ...makeClaim(source, page, name, new Map(), null), level: max }];
}

function guideIndex($: CheerioAPI, source: Source, page: URL, scope: string) {
  const claims: Claim[] = [];
  let prefix: number[] = [];
  for (const table of $(scope).find("table").toArray()) {
    const rows = $(table).find("tr").toArray().map(tr => $(tr).children("th,td").toArray());
    const header = (rows[0] ?? []).map(cell => key($(cell).text()));
    if (header[0] === "レベル" && header[1] === "必要ツム数") {
      prefix = [];
      for (const row of rows.slice(1, 5)) {
        const stage = prefix.length + 1;
        const copies = int($(row[1]).text(), 1000);
        if (key($(row[0]).text()) !== `${stage}→${stage + 1}` || copies === null) break;
        prefix.push(copies);
      }
      continue;
    }
    const totalColumn = header.indexOf("スキルMaxに必要な総ツム数");
    if (header[0] !== "ツム(キャラクター)" || totalColumn < 0) continue;
    const lastColumn = header.indexOf("5→6に必要なツム数");
    for (const cells of rows.slice(1)) {
      if (cells.length !== header.length) continue;
      const nameLink = $(cells[0]).find("a[href]").first();
      const link = sameSiteLink(nameLink.attr("href"), page);
      const detail = link && /^\/\d+\.html$/.test(new URL(link).pathname) ? link : null;
      const name = (detail && guideNames[new URL(detail).pathname]) || clean(nameLink.length ? nameLink.text() : $(cells[0]).text());
      const total = int($(cells[totalColumn]).text(), 1000);
      if (!validName(name) || total === null) continue;
      const finalStep = lastColumn < 0 ? null : int($(cells[lastColumn]).text(), 1000);
      const steps = finalStep !== null && prefix.length === 4 && 1 + prefix.reduce((sum, n) => sum + n, finalStep) === total
        ? [...prefix, finalStep] : null;
      claims.push({ ...makeClaim(source, page, name, new Map(), detail), steps, level: lastColumn >= 0 ? 6 : null });
    }
    prefix = [];
  }
  return claims;
}

function guideDetail($: CheerioAPI, source: Source, page: URL, scope: string) {
  const heading = clean($("h1.entry-title, h2.entry-title").first().text());
  const headingName = clean(/^ツムツム\s*(.+?)(?:の評価|のスキル|の使い方)/.exec(heading)?.[1] ?? "");
  const name = guideNames[page.pathname] ?? headingName;
  if (!validName(name)) return [];
  const fields = new Map<string, string>();
  const tables = $(scope).find("table").toArray();
  for (const table of tables) {
    $(table).find("tr").each((_, tr) => {
      const cells = $(tr).children("th,td");
      const label = key(cells.eq(0).text());
      if (cells.length === 2 && ["追加日", "初登場日", "入手方法", "期間限定", "常駐/期間限定", "常駐/限定", "限定/常駐", "分類"].includes(label)) {
        fields.set(label, clean(cells.eq(1).text()));
      }
    });
  }
  const skillTable = tables.find(table => /スキルMAXまでに必要なツム数|スキルレベル\s*必要枚数/i.test($(table).find("tr").first().text()));
  const transitions = skillTable ? $(skillTable).find("tr").toArray().filter(row =>
    /\d\s*(?:→|から)\s*\d/.test($(row).children().first().text().normalize("NFKC"))) : [];
  const allTransitionsFilled = transitions.every(row =>
    int(clean($(row).children().eq(1).text()).replace(/枚$/, ""), 1000) !== null);
  const profile = tables.map(table => $(table).find("tr").toArray().map(row => {
    const cells = $(row).children("th,td");
    return [key(cells.eq(0).text()), clean(cells.eq(1).text())];
  })).find(rows => rows.some(([label, value]) => label === "スキルレベル1" && value)
    && rows.some(([label]) => label === "スキルMAXまでに必要なツム数"));
  const profileLevels = profile?.flatMap(([label, value]) => {
    const match = /^スキルレベル(\d+)$/.exec(label);
    return match && value ? [Number(match[1])] : [];
  }) ?? [];
  const profileLevel = profileLevels.length > 0 && profileLevels.length <= 13 &&
    profileLevels.every((number, i) => number === i + 1) ? profileLevels.length : null;
  const profileTotal = int(profile?.find(([label]) => label === "スキルMAXまでに必要なツム数")?.[1] ?? "", 1000);
  const level = transitions.length && transitions.length <= 12 && allTransitionsFilled ? transitions.length + 1 :
    profileTotal !== null ? profileLevel : null;
  const action = ["分類", "常駐/期間限定", "常駐/限定", "限定/常駐", "期間限定", "入手方法"]
    .map(label => fields.get(label)).find(Boolean) ?? "";
  fields.set("分類", action);
  const claim = makeClaim(source, page, name, fields, null);
  const tableCategory = claim.category !== "unknown" ? claim.category :
    /^ハピネスBOX/i.test(action) ? "happiness" :
    /^(?:プレミアムBOX[+＋]|メダルBOX)/i.test(action) ? "plus" :
    /^(?:通常)?プレミアムBOXに常駐|^常駐ツム(?:$|\s|※|[。！])/.test(action) ? "permanent" :
    /^期間限定ツム(?:$|\s|※|[。！])/.test(action) ? "limited" : "unknown";
  const clauses = $(scope).find("p").toArray().flatMap(node => clean($(node).text()).split("。"));
  const subjects = [name, headingName].filter(Boolean).map(key);
  const own = clauses.map(key).filter(clause => subjects.some(subject => clause.startsWith(`${subject}は`) || clause.startsWith(`「${subject}」は`)));
  const permanent = own.some(clause => /プレミアムBOXから[^。]{0,32}常駐ツム/.test(clause));
  const limited = own.some(clause => /は[、,]?(?:プレミアムBOXから[^。]{0,18}出現する[、,]?)?期間限定(?:の)?ツム/.test(clause)) ||
    (own.some(clause => /プレミアムBOXから[^。]{0,24}出現/.test(clause)) &&
      clauses.some(clause => /^ボイスもツムも期間限定/.test(clause.trim())));
  const withdrawn = retiredPremium.has(page.pathname) && clauses.some(clause =>
    /2016年2月(?:以降|のプレミアムBOX仕様変更後以降)[^。]*(?:出なくなって|出現しなくなって|登場しなくなって)/.test(clause)) &&
    $(scope).find("tr").toArray().some(row => /復活登場|限定復活/.test($(row).text()) && /ピックアップ|セレクトBOX/.test($(row).text()));
  const factualCategory: Category = withdrawn ? "limited" : tableCategory !== "unknown" ? tableCategory :
    permanent && !limited ? "permanent" : limited && !permanent ? "limited" : "unknown";
  // If the total equals the cap, every transition necessarily costs one copy.
  const steps = transitionTable($, tables, level) ??
    (level !== null && level === profileTotal && profileLevel === level ? Array<number>(level - 1).fill(1) : null);
  return [{ ...claim, category: factualCategory, level, steps, ...(steps === null ? {} : { skillDetail: true as const }) },
    ...(withdrawn ? [{ ...makeClaim(source, page, name, new Map(), null, "withdrawal"), category: "limited" as const }] : [])];
}

const premiumGroups = new Map<string, Category>([
  ["常駐ツム", "permanent"], ["期間限定のツム", "limited"], ["プレミアムBOX+のツム", "plus"],
  ["アイテムストア限定のツム", "reward"], ["ピックアップ限定のツム", "limited"],
  ["イベント報酬のツム", "reward"], ["ログイン報酬のツム", "reward"],
  ["友達招待・ビンゴ報酬のツム", "reward"], ["ぬりえミッション報酬のツム", "reward"],
]);

function premiumBox($: CheerioAPI, source: Source, page: URL, scope: string) {
  const table = $(scope).find("table").filter((_, node) => {
    const headings = $(node).find("tr > td[colspan],tr > th[colspan]").map((_, cell) => key($(cell).text())).get();
    return ["常駐ツム", "期間限定のツム", "プレミアムBOX+のツム"].every(name => headings.includes(name));
  }).first();
  const rows: Claim[] = [];
  let category: Category = "unknown";
  table.find("tr").each((_, tr) => {
    const cells = $(tr).children("td,th");
    if (cells.length === 1 && Number(cells.first().attr("colspan")) > 1) {
      category = premiumGroups.get(key(cells.first().text())) ?? "unknown";
      return;
    }
    if (category === "unknown") return;
    cells.find("a[href]").each((_, anchor) => {
      const detail = sameSiteLink($(anchor).attr("href"), page);
      if (!detail || !/^\/\d+\.html$/.test(new URL(detail).pathname)) return;
      const path = new URL(detail).pathname;
      const name = guideNames[path] ?? clean($(anchor).text());
      if (!validName(name)) return;
      rows.push({ ...makeClaim(source, page, name, new Map(), detail, "availability"),
        category: category === "permanent" && retiredPremium.has(path) ? "unknown" : category });
    });
  });
  if (["permanent", "limited", "plus"].some(category => !rows.some(row => row.category === category))) return [];
  return rows;
}

function monthlyBox($: CheerioAPI, source: Source, page: URL, scope: string) {
  if (page.pathname === "/") {
    const links = new Set<string>();
    $("a[href]").each((_, node) => {
      if (!/^\d{4}年\d{1,2}月最新情報まとめ$/.test(key($(node).text()))) return;
      const link = sameSiteLink($(node).attr("href"), page);
      if (link && /^\/\d+\.html$/.test(new URL(link).pathname)) links.add(link);
    });
    return { claims: [], links: Array.from(links).slice(0, 2) };
  }
  const claims: Claim[] = [];
  $(scope).find("table").each((_, table) => {
    let name = "", date: string | null = null;
    $(table).find("tr").each((_, tr) => {
      const lines = $(tr).clone().find("br").replaceWith("\n").end().text().split("\n").map(clean).filter(Boolean);
      const heading = /^新ツム\d+[:：](.+)$/.exec(lines[0] ?? "");
      if (heading) { name = clean(heading[1]); date = null; return; }
      if ($(tr).children("th").length) { name = ""; return; }
      if (!validName(name)) return;
      const start = lines.find(line => /^追加日[:：]/.test(line));
      if (start) date = parseDate(start.replace(/^追加日[:：]/, ""));
      const method = lines.find(line => /^入手方法[:：]/.test(line))?.normalize("NFKC").replace(/^入手方法:/, "").trim();
      if (!method || !date) return;
      const category: Category = /^プレミアムBOX\+/i.test(method) ? "plus" :
        /^プレミアムBOX\/常駐/i.test(method) ? "permanent" :
        /^プレミアムBOX\/期間限定/i.test(method) ? "limited" :
        /^(?:キャンペーン|イベント|ログイン).*報酬/.test(method) ? "reward" : "unknown";
      const detail = sameSiteLink($(tr).find("a[href]").first().attr("href"), page);
      claims.push({ ...makeClaim(source, page, name, new Map(), detail, "debut"), date, category });
      name = "";
    });
  });
  return { claims, links: [] };
}

function officialBlocks($: CheerioAPI, source: Source, page: URL, scope: string) {
  const claims: Claim[] = [];
  const body = clean($(scope).clone().find("br").replaceWith(" ").end().text());
  const item = /【新ツム概要】\s*([^()（）:：。]{2,85})\s*[（(]([^()（）]{1,55})[)）]\s*[:：]/g;
  const declarations = Array.from(body.matchAll(item));
  const title = clean($("h1.article-title,h1.c-ttl,h1").first().text());
  const titled = /^(?:【[^】]{1,35}】)?\s*((?:「[^」]{2,80}」(?:と|、|・|及び|および|＆)?\s*)+)が(?:期間限定で)?(?:新登場|登場).*新ツム/.exec(title);
  const titleNames = titled ? Array.from(titled[1].matchAll(/「([^」]+)」/g)).map(match => clean(match[1])) : [];
  const all = new Set<string>();
  for (const [i, match] of declarations.entries()) {
    const name = clean(match[1]);
    if (!validName(name)) continue;
    const left = body.slice(declarations[i - 1]?.index ?? 0, match.index ?? 0);
    const dateMatches = Array.from(left.matchAll(/【登場期間】\s*(\d{4}年\d{1,2}月\d{1,2}日)/g));
    const date = dateMatches.at(-1)?.[1] ?? null;
    const reward = /キャンペーンに参加するだけで[^【]{0,100}(?:がもらえる|がもらえます)/.test(left.slice(-400));
    const category: Category = reward ? "reward" : /期間限定/.test(match[2]) ? "limited" : "unknown";
    claims.push({ ...makeClaim(source, page, name, new Map(), null, "debut"), date: date && parseDate(date), category });
    all.add(identityKey(name));
  }
  for (const name of titleNames.filter(validName)) {
    if (all.has(identityKey(name))) continue;
    const dates = Array.from(body.matchAll(/【登場期間】\s*(\d{4}年\d{1,2}月\d{1,2}日)/g));
    const date = dates.length === 1 ? parseDate(dates[0][1]) : null;
    claims.push({ ...makeClaim(source, page, name, new Map(), null, "debut"), date,
      category: /期間限定で登場/.test(title) ? "limited" : "unknown" });
  }
  return claims;
}

function happinessBox($: CheerioAPI, source: Source, page: URL, scope: string) {
  const rows: Claim[] = [];
  if (page.pathname === "/2077.html") {
    const table = $(scope).find("table").filter((_, node) => {
      const headers = $(node).find("tr").first().children().map((_, cell) => key($(cell).text())).get();
      return headers[0] === "順位" && headers[1] === "ツム(キャラクター)";
    }).first();
    table.find("tr").slice(1).each((_, line) => {
      const cell = $(line).children("th,td").eq(1);
      const name = clean(cell.find("a[href]").first().text());
      const info = clean(cell.text()).normalize("NFKC");
      const released = /\((\d{4}\.\d{2}\.\d{2})追加(?:[/)]|$)/.exec(info)?.[1];
      if (validName(name)) rows.push({ ...makeClaim(source, page, name, new Map(), null),
        date: released ? parseDate(released) : null,
        category: /イベントクリア報酬/.test(info) ? "reward" : "unknown",
      });
    });
    return rows;
  }
  let inBox = false;
  $(scope).find("table tr").each((_, line) => {
    const cells = $(line).children("th,td");
    const label = key(cells.first().text());
    const heading = cells.length === 1 && (cells.first().is("th") || Number(cells.first().attr("colspan") ?? 1) > 1);
    if (heading) inBox = label === "ハピネスBOXのツム";
    if (heading || !inBox || !cells.length) return;
    cells.each((_, cell) => {
      const link = $(cell).find("a[href]").first();
      const name = clean(link.text());
      if (!validName(name)) return;
      rows.push({ ...makeClaim(source, page, name, new Map(), null), category: "happiness" });
      // Source table 「ハピネスツムのスキルレベルに応じた必要なツム数と総ツム数一覧」:
      // +2, +4, plus the first copy. This applies to the explicitly listed BOX members.
      rows.push({ ...makeClaim(source, new URL("https://xn--bdka7fb.jp/4139.html"), name, new Map(), null),
        source: "historical-skill-counts", level: 3, steps: [2, 4] });
    });
  });
  return rows;
}

export function parsePage(html: string, page: URL, source: Source) {
  const $ = load(html);
  $("script,style,nav,footer,aside,template").remove();
  const scope = source.root || "body";
  if (source.adapter === "happiness-guide") return { claims: happinessBox($, source, page, scope), links: [] };
  if (source.adapter === "monthly-guide") return monthlyBox($, source, page, scope);
  if (source.adapter === "premium-guide") return {
    claims: source.kind === "index" ? premiumBox($, source, page, scope) : guideDetail($, source, page, scope), links: [],
  };
  if (source.adapter === "jp-catalog") return {
    claims: source.kind === "index" ? japaneseIndex($, source, page, scope) : japaneseDetail($, source, page, scope),
    links: [],
  };
  if (source.adapter === "skill-guide") return {
    claims: source.kind === "index" ? guideIndex($, source, page, scope) : guideDetail($, source, page, scope),
    links: [],
  };
  const { claims, tables } = tabular($, scope, source, page);
  const links = new Map<string, string | null>();
  if (source.itemPath) {
    $(scope).find("a[href]").each((_, node) => {
      const url = sameSiteLink($(node).attr("href"), page, source.itemPath);
      if (!url || url === page.href) return;
      if (source.archivePages && !/^\/archives\/\d+\.html$/.test(new URL(url).pathname)) return;
      const name = clean($(node).attr("data-tsum-name") || $(node).text());
      if (source.archivePages) {
        if (/ツムツム|新ツム|復活/.test(name)) links.set(url, null);
      } else if (validName(name)) links.set(url, name);
      else if (source.kind === "announcements" && /ツムツム|新ツム/.test(name)) links.set(url, null);
    });
  }
  if (source.kind === "index" && source.itemPath && source.root && claims.length === 0) {
    for (const [detail, name] of links) if (name) claims.push(makeClaim(source, page, name, new Map(), detail));
  }
  if (source.kind === "detail") {
    const facts = new Map<string, string>();
    const recognized = new Set(Object.values(labels).flat().map(key));
    for (const table of tables) {
      $(table).find("tr").each((_, node) => {
        const cells = $(node).children("th,td");
        if (cells.length !== 2) return;
        const label = key(cells.eq(0).text());
        if (recognized.has(label)) facts.set(label, clean(cells.eq(1).text()));
      });
    }
    $(scope).find("dt").each((_, node) => {
      const label = key($(node).text());
      if (recognized.has(label)) facts.set(label, clean($(node).next("dd").text()));
    });
    const explicit = labels.name.map(label => facts.get(key(label))).find(Boolean);
    const head = clean($(scope).find("h1").first().text()).replace(/の(?:評価|使い方|スキル|ステータス).*$/, "");
    const name = explicit ?? head;
    if (validName(name) && facts.size) {
      const max = int(labels.max.map(label => facts.get(key(label))).find(Boolean) ?? "", 13);
      claims.push(makeClaim(source, page, name, facts, null, "catalog", transitionTable($, tables, max)));
    }
  }
  if (source.kind === "announcements" && !(source.archivePages && /\/cat_/.test(page.pathname))) {
    claims.push(...announcementNames($, scope, source, page));
    if (source.adapter === "line-news") claims.push(...officialBlocks($, source, page, scope));
  }
  return { claims, links: Array.from(links.keys()) };
}

export function parseFeed(xml: string, page: URL, source: Source) {
  const $ = load(xml, { xmlMode: true });
  if (!$("rss,feed,rdf\\:RDF").length) throw new Error("RSS / Atom の形式を確認できません。");
  return $("item, entry").toArray().flatMap(item => {
    const entry = $(item);
    const title = clean(entry.find("title").first().text());
    if (!/ツムツム|新ツム|復活ツム|再登場ツム/.test(title) && !/ツムツム/.test(entry.find("category").text())) return [];
    const anchor = entry.find('link[rel="alternate"],link:not([rel])').first();
    const link = sameSiteLink(anchor.attr("href") || anchor.text(), page, source.itemPath);
    return link ? [link] : [];
  });
}
