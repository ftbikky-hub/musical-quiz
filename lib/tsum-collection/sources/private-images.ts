import { createHash } from "node:crypto";
import type { SupabaseClient } from "@supabase/supabase-js";
import { load } from "cheerio";
import sharp from "sharp";
import { privateImageBucket, type ImageRecord } from "../images.ts";
import type { Tsum } from "../model.ts";
import { type makeFetcher, SourceBlocked } from "./acquire.ts";
import { identityKey, parseJapaneseImageIndex } from "./html.ts";
import type { ImageCatalog, SourcePolicy } from "./types.ts";

export async function thumbnail(bytes: Uint8Array) {
  const image = sharp(bytes, { limitInputPixels: 4_000_000, pages: 1, failOn: "error" });
  const { format } = await image.metadata();
  if (!format || !["jpeg", "png", "webp", "heif"].includes(format)) throw new Error("使用可能な静止画像の形式を確認できません。");
  return image.rotate().resize(160, 160, { fit: "inside", withoutEnlargement: true }).webp({ quality: 80 }).toBuffer();
}

export function imageTermsDigest(html: string) {
  const $ = load(html);
  $("script,style,nav,footer,aside,template").remove();
  return createHash("sha256").update($("main").text().replace(/\s+/g, " ").trim()).digest("hex");
}

type IndexEntry = ReturnType<typeof parseJapaneseImageIndex>[number];
type Candidate = { image: string; page: string; terms: string; basis: string };
type Match = { candidate: Candidate } | { reason: string; page: string };

export function matchImageCatalog(index: IndexEntry[], config: ImageCatalog) {
  const byName = new Map<string, IndexEntry[]>();
  const byDetail = new Map(index.map(row => [new URL(row.detail).pathname, row]));
  for (const row of index) {
    const key = identityKey(row.name);
    byName.set(key, [...(byName.get(key) ?? []), row]);
  }
  const aliases = new Map(config.aliases.map(alias => [alias.name, alias]));
  return (tsum: Tsum): Match => {
    const alias = aliases.get(tsum.name);
    const named = byName.get(identityKey(tsum.name)) ?? [];
    const matches = named.filter(row => tsum.collection_order === null || row.collectionOrder === tsum.collection_order);
    const explicit = alias && byDetail.get(alias.detail);
    const match = explicit && (tsum.collection_order === null || explicit.collectionOrder === tsum.collection_order)
      ? explicit : matches.length === 1 ? matches[0] : null;
    if (!match) return { page: config.url, reason: named.length ?
      "図鑑の名称・版・索引番号だけでは画像を一意に照合できません。" : "確認済みの画像取得元に対応する日本版の掲載を確認できません。" };
    if (!match.image) return { page: match.detail, reason: "一致した日本版の掲載にツム画像がありません。" };
    return { candidate: { image: match.image, page: match.detail, terms: config.terms,
      basis: `${config.basis}（${config.checked}確認）${alias && match === explicit ? ` 同じ版の名称・スキル・最大スコアを照合。比較資料 ${alias.evidence}` : ""}` } };
  };
}

type StoredImage = ImageRecord & { object_path?: string };
export async function readImageRecords(db: SupabaseClient) {
  const { data, error } = await db.rpc("tsum_image_records");
  if (error) throw new Error(error.message);
  return data as StoredImage[];
}

async function writeImages(db: SupabaseClient, entries: Omit<StoredImage, "checked_at">[]) {
  const { error } = await db.rpc("tsum_image_write", { entries });
  if (error) throw new Error(error.message);
}

const reasonOf = (error: unknown) => error instanceof Error ? error.message.slice(0, 470) : "画像取得に失敗しました。";

export async function syncPrivateImages(db: SupabaseClient, rows: Tsum[], newIds: Set<string>, policy: SourcePolicy,
  max: number, fetcher: ReturnType<typeof makeFetcher>) {
  const result = { stored: 0, failed: 0, unavailable: 0, errors: [] as string[] };
  if (!policy.imageCatalog && !policy.images.length) return result;
  // Fail before downloads or uploads if a private beneficiary has not been assigned.
  await writeImages(db, []);
  const previous = await readImageRecords(db);
  const already = new Map(previous.map(record => [record.id, record]));
  const objects = new Map(previous.flatMap(record => record.source_image && record.object_path ? [[record.source_image, record.object_path]] : []));
  const settings = policy.imageCatalog;
  const manual = new Map(policy.images.map(record => [identityKey(record.name), record]));
  let match: ReturnType<typeof matchImageCatalog> | undefined;
  let sourceError: string | null = null;
  if (settings) {
    try {
      const terms = await fetcher.page(new URL(settings.terms));
      if (imageTermsDigest(terms) !== settings.termsTextSha256) throw new Error("取得元の案内が変わりました。利用条件の再確認が必要です。");
      const index = parseJapaneseImageIndex(await fetcher.page(new URL(settings.url)), new URL(settings.url));
      if (index.length < 700) throw new Error("日本版の索引を十分に確認できません。");
      match = matchImageCatalog(index, settings);
    } catch (error) {
      sourceError = reasonOf(error);
      result.errors.push(sourceError);
    }
  }

  const pending = rows.filter(row => already.get(row.id)?.status !== "stored").sort((a, b) =>
    Number(newIds.has(b.id)) - Number(newIds.has(a.id)) ||
    (already.get(a.id)?.checked_at ?? "").localeCompare(already.get(b.id)?.checked_at ?? ""));
  const storage = db.storage.from(privateImageBucket);
  const blocked = new Map<string, string>();
  const batch: Omit<StoredImage, "checked_at">[] = [];
  let attempts = 0;
  async function record(row: Omit<StoredImage, "checked_at">) {
    batch.push(row);
    if (batch.length === 25) {
      await writeImages(db, batch);
      batch.length = 0;
    }
  }
  for (const tsum of pending) {
    const fallback = manual.get(identityKey(tsum.name));
    const fromIndex = match?.(tsum);
    const candidates = [
      ...(fromIndex && "candidate" in fromIndex ? [fromIndex.candidate] : []),
      ...(fallback ? [{ image: fallback.url, page: fallback.sourcePage ?? fallback.terms, terms: fallback.terms, basis: fallback.license }] : []),
    ];
    if (!candidates.length) {
      const reason = sourceError ?? (fromIndex && "reason" in fromIndex ? fromIndex.reason : "利用条件を確認した画像取得元がありません。");
      const old = already.get(tsum.id);
      if (old?.reason === reason && Date.now() - Date.parse(old.checked_at) < 20 * 60 * 60 * 1000) continue;
      const status = sourceError ? "failed" : "unavailable";
      await record({ id: tsum.id, status, source_page: fromIndex && "page" in fromIndex ? fromIndex.page : settings?.url ?? null,
        source_image: null, terms: settings?.terms ?? null, basis: settings?.basis ?? null, reason });
      result[status]++;
      continue;
    }
    let failure: { item: Candidate; reason: string } | null = null;
    let stored = false;
    for (const item of candidates) {
      const url = new URL(item.image);
      let path = objects.get(item.image);
      const stop = blocked.get(url.origin);
      if (!path && (stop || attempts >= max)) {
        if (stop) failure = { item, reason: stop };
        continue;
      }
      try {
        if (!path) {
          attempts++;
          const data = await thumbnail(await fetcher.image(url));
          path = `${createHash("sha256").update(data).digest("hex")}.webp`;
          const { error } = await storage.upload(path, data, { contentType: "image/webp", cacheControl: "0", upsert: false });
          if (error && (!("statusCode" in error) || String(error.statusCode) !== "409")) throw new Error(error.message);
          objects.set(item.image, path);
        }
      } catch (error) {
        const reason = reasonOf(error);
        if (error instanceof SourceBlocked) blocked.set(url.origin, reason);
        failure = { item, reason };
        continue;
      }
      await record({ id: tsum.id, status: "stored", object_path: path, source_page: item.page, source_image: item.image,
        terms: item.terms, basis: item.basis, reason: null });
      result.stored++;
      stored = true;
      break;
    }
    if (!stored && failure) {
      const { item, reason } = failure;
      await record({ id: tsum.id, status: "failed", source_page: item.page, source_image: item.image, terms: item.terms, basis: item.basis, reason });
      result.failed++;
    }
  }
  if (batch.length) await writeImages(db, batch);
  if (result.failed && !result.errors.length) result.errors.push(`画像 ${result.failed} 件の取得・保存に失敗しました。詳細は新ツム管理に記録しました。`);
  return result;
}
