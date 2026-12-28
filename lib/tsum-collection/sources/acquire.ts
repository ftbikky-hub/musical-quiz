import robotsParser from "robots-parser";
import { secureUrl } from "../catalog.ts";
import { parseFeed, parsePage, parseDate } from "./html.ts";
import type { Claim, ImageCatalog, ImagePermission, Source, SourceKind, SourcePolicy, SourceResult } from "./types.ts";

const kinds = new Set<SourceKind>(["index", "detail", "feed", "announcements"]);
const officialHosts = new Set(["linegame-official.blog.jp", "www.lycorp.co.jp", "www.disney.co.jp", "help2.line.me"]);
const agent = "TSUMCollection/1.1";
export class SourceBlocked extends Error {}
const delay = (ms: number) => new Promise<void>(resolve => setTimeout(resolve, ms));

function plainObject(v: unknown): v is Record<string, unknown> {
  return v !== null && typeof v === "object" && !Array.isArray(v);
}
function text(v: unknown, limit: number) {
  return typeof v === "string" && v.trim() !== "" && v.length <= limit;
}

export function parseSourcePolicy(input: string | undefined): SourcePolicy {
  if (!input) return { sources: [], images: [] };
  if (input.length > 1500000) throw new Error("取得設定のサイズ上限を超えています。");
  const config: unknown = JSON.parse(input);
  if (!plainObject(config) || !Array.isArray(config.sources) || config.sources.length > 12 ||
    (config.images !== undefined && (!Array.isArray(config.images) || config.images.length > 1500))) {
    throw new Error("取得設定の sources / images を確認してください。");
  }
  const ids = new Set<string>();
  const sources: Source[] = [];
  for (const entry of config.sources) {
    if (!plainObject(entry) || typeof entry.id !== "string" || !/^[a-z][a-z0-9-]{1,39}$/.test(entry.id) || ids.has(entry.id) ||
      typeof entry.publisher !== "string" || !/^[a-z][a-z0-9-]{1,49}$/.test(entry.publisher) ||
      typeof entry.url !== "string" || !secureUrl(entry.url) ||
      !kinds.has(entry.kind as SourceKind) || (entry.authority !== "official" && entry.authority !== "reference")) {
      throw new Error("取得元ID、発行元、HTTPSの取得先、取得形式を確認してください。");
    }
    if (entry.authority === "official" && !officialHosts.has(new URL(entry.url).hostname)) {
      throw new Error("公式情報源のドメインを確認してください。");
    }
    if (entry.authority === "official" && entry.publisher !== "line-disney") {
      throw new Error("LINE GAME・LINEヤフー・ディズニー公式の情報源には共通の発行元ID line-disney を使用してください。");
    }
    if (entry.adapter != null && !["jp-catalog", "skill-guide", "line-news", "happiness-guide", "premium-guide", "monthly-guide"].includes(String(entry.adapter))) {
      throw new Error("取得元アダプターを確認してください。");
    }
    if (entry.enabled === false) { ids.add(entry.id); continue; }
    if (!plainObject(entry.review) || typeof entry.review.terms !== "string" || !secureUrl(entry.review.terms) ||
      !text(entry.review.basis, 1000) || typeof entry.review.checked !== "string" ||
      !/^\d{4}-\d{2}-\d{2}$/.test(entry.review.checked) || !parseDate(entry.review.checked)) {
      throw new Error(`${entry.id} の取得・保存の利用条件、確認日、根拠が必要です。`);
    }
    if (entry.itemPath != null && (typeof entry.itemPath !== "string" || !/^\/(?!\/)[^?#]{1,100}$/.test(entry.itemPath))) {
      throw new Error(`${entry.id} の記事URL範囲を確認してください。`);
    }
    if (entry.root != null && !text(entry.root, 150)) throw new Error("本文の指定を確認してください。");
    if (entry.minRows != null && (!Number.isInteger(entry.minRows) || Number(entry.minRows) < 1 || Number(entry.minRows) > 2500)) {
      throw new Error("一覧に期待する最低件数を確認してください。");
    }
    if (entry.extraDetails !== undefined && (entry.adapter !== "premium-guide" || !Array.isArray(entry.extraDetails) ||
      entry.extraDetails.length > 6 || entry.extraDetails.some(path => typeof path !== "string" || !/^\/\d+\.html$/.test(path)))) {
      throw new Error("分類一覧の個別補足ページを確認してください。");
    }
    for (const [value, maximum] of [[entry.detailLimit, 800], [entry.archivePages, 50]] as const) {
      if (value !== undefined && (!Number.isInteger(value) || Number(value) < 0 || Number(value) > maximum)) {
        throw new Error("個別ページの取得上限を確認してください。");
      }
    }
    ids.add(entry.id);
    sources.push(entry as Source);
  }
  const images: ImagePermission[] = [];
  for (const value of (config.images ?? []) as unknown[]) {
    if (!plainObject(value) || !text(value.name, 120) || typeof value.url !== "string" || !secureUrl(value.url) ||
      typeof value.terms !== "string" || !secureUrl(value.terms) || !text(value.license, 450) ||
      !["owner-private", "public-rehosting"].includes(String(value.scope)) ||
      (value.sourcePage !== undefined && (typeof value.sourcePage !== "string" || !secureUrl(value.sourcePage)))) {
      throw new Error("本人限定での画像保存・縮小に関する取得条件を確認してください。");
    }
    images.push(value as ImagePermission);
  }
  const imageCatalog = config.imageCatalog;
  if (imageCatalog !== undefined && (!plainObject(imageCatalog) || imageCatalog.scope !== "owner-private" ||
    imageCatalog.url !== "https://www.tsumtsum.app/tsum/" || imageCatalog.terms !== "https://www.tsumtsum.app/about/" ||
    !text(imageCatalog.basis, 700) || typeof imageCatalog.checked !== "string" || !parseDate(imageCatalog.checked) ||
    typeof imageCatalog.termsTextSha256 !== "string" || !/^[0-9a-f]{64}$/.test(imageCatalog.termsTextSha256) ||
    !Array.isArray(imageCatalog.aliases) || imageCatalog.aliases.length > 40 || imageCatalog.aliases.some(alias =>
      !plainObject(alias) || !text(alias.name, 120) || typeof alias.detail !== "string" ||
      !/^\/tsum\/[a-z0-9_-]+\/$/.test(alias.detail) || typeof alias.evidence !== "string" || !secureUrl(alias.evidence)))) {
    throw new Error("図鑑画像の取得条件と照合設定を確認してください。");
  }
  return { sources, images, ...(imageCatalog ? { imageCatalog: imageCatalog as ImageCatalog } : {}) };
}

export async function boundedBody(response: Response, maximum: number) {
  if (!response.body) throw new Error("レスポンス本文がありません。");
  const reader = response.body.getReader();
  let length = 0;
  const parts: Uint8Array[] = [];
  try {
    for (;;) {
      const { value, done } = await reader.read();
      if (done) break;
      length += value.byteLength;
      if (length > maximum) throw new Error("取得サイズが上限を超えました。");
      parts.push(value);
    }
  } finally { await reader.cancel().catch(() => undefined); }
  const output = new Uint8Array(length);
  let offset = 0;
  for (const part of parts) { output.set(part, offset); offset += part.length; }
  return output;
}

export function makeFetcher(request: typeof fetch = fetch, pause: (ms: number) => Promise<void> = delay) {
  const robotsByOrigin = new Map<string, Promise<ReturnType<typeof robotsParser>>>();
  const lastRequest = new Map<string, number>();
  async function get(url: URL, accept: string) {
    const prior = lastRequest.get(url.origin);
    if (prior !== undefined) await pause(Math.max(0, 600 - (Date.now() - prior)));
    lastRequest.set(url.origin, Date.now());
    let response = await request(url, { headers: { "User-Agent": agent, Accept: accept }, signal: AbortSignal.timeout(7500), redirect: "manual" });
    if (response.status === 502 || response.status === 503 || response.status === 504) {
      await response.body?.cancel();
      await pause(700);
      response = await request(url, { headers: { "User-Agent": agent, Accept: accept }, signal: AbortSignal.timeout(7500), redirect: "manual" });
    }
    return response;
  }
  async function checked(url: URL, accept: string) {
    if (!secureUrl(url.href)) throw new Error("HTTPS の取得先が必要です。");
    const robotsUrl = new URL("/robots.txt", url);
    if (!robotsByOrigin.has(url.origin)) {
      robotsByOrigin.set(url.origin, (async () => {
        const response = await get(robotsUrl, "text/plain");
        if (response.status === 404 || response.status === 410) {
          await response.body?.cancel();
          return robotsParser(robotsUrl.href, "");
        }
        if (!response.ok) {
          await response.body?.cancel();
          throw new Error(`robots.txt を確認できません (HTTP ${response.status})。`);
        }
        return robotsParser(robotsUrl.href, new TextDecoder().decode(await boundedBody(response, 500000)));
      })());
    }
    const policy = await robotsByOrigin.get(url.origin)!;
    if (policy.isAllowed(url.href, agent) === false) throw new Error("robots.txt が取得を許可していません。");
    const recommended = policy.getCrawlDelay(agent) ?? 0;
    if (recommended > 10) throw new Error("配信元の取得間隔が実行枠を超えています。");
    if (recommended > 0 && lastRequest.has(url.origin)) {
      await pause(Math.max(0, recommended * 1000 - (Date.now() - lastRequest.get(url.origin)!)));
    }
    const response = await get(url, accept);
    if (!response.ok) {
      await response.body?.cancel();
      const retry = response.headers.get("retry-after");
      const message = `HTTP ${response.status}${retry ? ` (Retry-After ${retry.slice(0, 50)})` : ""}。`;
      if (response.status === 429 || response.status === 403) throw new SourceBlocked(message);
      throw new Error(message);
    }
    return response;
  }
  return {
    async page(url: URL) {
      const response = await checked(url, "text/html,application/xhtml+xml,application/rss+xml,application/atom+xml,application/xml,text/xml");
      const bytes = await boundedBody(response, 3_000_000);
      const header = response.headers.get("content-type") ?? "";
      const prefix = new TextDecoder().decode(bytes.slice(0, 1500));
      const charset = /charset\s*=\s*["']?([\w-]+)/i.exec(header)?.[1] ??
        /charset\s*=\s*["']?([\w-]+)/i.exec(prefix)?.[1] ?? "utf-8";
      return new TextDecoder(charset, { fatal: true }).decode(bytes);
    },
    async image(url: URL) {
      const response = await checked(url, "image/avif,image/webp,image/png,image/jpeg");
      if (!/^image\/(jpeg|png|webp|avif)(?:\s*;|$)/i.test(response.headers.get("content-type") ?? "")) {
        await response.body?.cancel();
        throw new Error("許可された静止画像の形式を確認できません。");
      }
      return boundedBody(response, 5_000_000);
    },
  };
}

export async function acquireSource(source: Source, fetcher: ReturnType<typeof makeFetcher>,
  options: { limit: number; knownName: (name: string) => boolean; knownDetail: (claim: Claim) => boolean;
    detailPriority?: (claim: Claim) => number }) {
  const result: SourceResult = { id: source.id, status: "ok", pages: 0, count: 0, messages: [] };
  const claims: Claim[] = [];
  const origin = new URL(source.url);
  async function get(url: URL) {
    const html = await fetcher.page(url);
    result.pages++;
    return html;
  }
  try {
    const html = await get(origin);
    const parsed: { claims: Claim[]; links: string[] } = source.kind === "feed" ? { claims: [], links: parseFeed(html, origin, source) } : parsePage(html, origin, source);
    claims.push(...parsed.claims);
    if (source.kind === "index") {
      const unique = new Set(parsed.claims.map(row => row.name));
      result.listed = unique.size;
      if (unique.size < (source.minRows ?? 1)) {
        throw new Error(`一覧の件数不足（${unique.size}件）。取得形式または掲載範囲を確認してください。`);
      }
    }
    const feed = source.kind === "feed" || source.kind === "announcements";
    const cap = Math.min(options.limit, source.detailLimit ?? options.limit);
    if (source.archivePages && source.kind === "announcements") {
      for (let page = 2; page <= source.archivePages && parsed.links.length < cap; page++) {
        const archive = new URL(origin);
        archive.searchParams.set("p", String(page));
        try {
          const next = parsePage(await get(archive), archive, source);
          const missing = next.links.filter(link => !parsed.links.includes(link));
          if (!missing.length) break;
          parsed.links.push(...missing);
        } catch (error) {
          result.status = "partial";
          result.messages.push(`告知一覧 ${page}ページ目 · ${error instanceof Error ? error.message : "取得失敗"}`);
          break;
        }
      }
    }
    const pendingDetails = (rows: Claim[]) => rows.filter(row => row.detail && (!options.knownName(row.name) || !options.knownDetail(row)))
      .sort((a, b) => (options.detailPriority?.(b) ?? 0) - (options.detailPriority?.(a) ?? 0));
    const supplements = (source.extraDetails ?? []).map(path => new URL(path, origin).href);
    const links = feed ? parsed.links.slice(0, cap) :
      Array.from(new Set([...supplements, ...pendingDetails(parsed.claims).map(row => row.detail!)])).slice(0, cap);
    for (const link of links) {
      // Feed entries and detail pages always stay on the configured origin.
      const url = new URL(link);
      if (url.origin !== origin.origin) continue;
      try {
        const html = await get(url);
        const detail = parsePage(html, url, { ...source, kind: feed ? "announcements" : "detail" });
        claims.push(...detail.claims);
      } catch (error) {
        result.status = "partial";
        if (result.messages.length < 10) result.messages.push(`${url.pathname}: ${error instanceof Error ? error.message : "取得に失敗しました。"}`);
        if (error instanceof SourceBlocked) break;
      }
    }
    if (source.adapter === "monthly-guide") {
      for (const link of new Set(pendingDetails(claims).map(row => row.detail!))) {
        if (result.pages >= cap + 1) break;
        try {
          const url = new URL(link);
          const detail = parsePage(await get(url), url, { ...source, adapter: "skill-guide", kind: "detail", root: ".entry-content" });
          claims.push(...detail.claims);
        } catch (error) {
          result.status = "partial";
          result.messages.push(`${new URL(link).pathname}: ${error instanceof Error ? error.message : "取得に失敗しました。"}`);
          if (error instanceof SourceBlocked) break;
        }
      }
    }
    if (feed && !claims.length && links.length > 0 && result.status === "ok") {
      result.messages.push("対象の見出しから明示的な初登場・復活候補は検出されませんでした。");
    }
    if (source.kind === "announcements" && !claims.length && !links.length) {
      result.status = "partial";
      result.messages.push("一覧から告知記事を抽出できませんでした。");
    }
    if (source.kind === "feed" && !links.length && result.status === "ok") {
      result.status = "partial";
      result.messages.push("配信中の対象記事を確認できませんでした。");
    }
  } catch (error) {
    result.status = "failed";
    result.messages.push(error instanceof Error ? error.message : "取得に失敗しました。");
    return { claims: [], result };
  }
  result.count = claims.length;
  return { claims, result };
}
