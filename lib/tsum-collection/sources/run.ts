import { createHash } from "node:crypto";
import type { SupabaseClient } from "@supabase/supabase-js";
import sharp from "sharp";
import { jpDate, type Tsum } from "../model.ts";
import { acquireSource, makeFetcher, parseSourcePolicy } from "./acquire.ts";
import { identityKey as searchKey } from "./html.ts";
import { catalogCoverage, projectedCatalog, reconcile } from "./reconcile.ts";
import type { AcquisitionReport, Claim, SourcePolicy, Trace, Update } from "./types.ts";

const bucket = "tsum-thumbnails";

type StoredTrace = { id: string; skill_max: number | null; last_return: string | null; proofs: Trace["proofs"]; conflicts: string[] };
async function readState(db: SupabaseClient | null) {
  if (!db) return { rows: [] as Tsum[], traces: [] as Trace[] };
  const { data, error } = await db.rpc("tsum_native_master");
  if (error) throw new Error(error.message);
  return { rows: data.rows as Tsum[], traces: (data.traces as StoredTrace[]).map(row => ({
    id: row.id, skillMax: row.skill_max, lastReturn: row.last_return, proofs: row.proofs, conflicts: row.conflicts,
  })) };
}

export async function thumbnail(bytes: Uint8Array) {
  const image = sharp(bytes, { limitInputPixels: 4_000_000, pages: 1, failOn: "error" });
  const { format } = await image.metadata();
  if (!format || !["jpeg", "png", "webp", "heif"].includes(format)) throw new Error("使用可能な静止画像の形式を確認できません。");
  return image.rotate().resize(160, 160, { fit: "inside", withoutEnlargement: true }).webp({ quality: 80 }).toBuffer();
}

async function attachImages(policy: SourcePolicy, rows: Tsum[], updates: Update[], db: SupabaseClient, maximum: number,
  fetcher: ReturnType<typeof makeFetcher>, report: AcquisitionReport) {
  const known = new Map(projectedCatalog(rows, updates).map(row => [searchKey(row.name), row]));
  const pending = new Map(updates.map(row => [row.id, row]));
  for (const permission of policy.images.filter(item => {
    const match = known.get(searchKey(item.name));
    return match && !match.image_url;
  }).slice(0, maximum)) {
    const row = known.get(searchKey(permission.name))!;
    try {
      const data = await thumbnail(await fetcher.image(new URL(permission.url)));
      const hash = createHash("sha256").update(data).digest("hex");
      const filename = `${hash}.webp`;
      const storage = db.storage.from(bucket);
      const { error } = await storage.upload(filename, data, { contentType: "image/webp", cacheControl: "31536000", upsert: false });
      if (error && !("statusCode" in error && String(error.statusCode) === "409")) throw new Error(error.message);
      const { data: location } = storage.getPublicUrl(filename);
      pending.set(row.id, { ...row, image_url: location.publicUrl, image_license: `${permission.license} · ${permission.terms}`.slice(0, 500) });
    } catch (error) {
      report.errors.push(`${row.name} の画像取得に失敗 · ${error instanceof Error ? error.message : "画像処理エラー"}`);
    }
  }
  return Array.from(pending.values());
}

export async function runNativeCatalog(options: {
  mode: AcquisitionReport["mode"]; db: SupabaseClient | null; policy: string | undefined;
  detailLimit: number; imageLimit: number; fetcher?: ReturnType<typeof makeFetcher>;
}) {
  const { mode, db } = options;
  const startedAt = new Date().toISOString();
  const report: AcquisitionReport = {
    id: crypto.randomUUID(), mode, status: "failed", startedAt, sources: [],
    observed: 0, additions: 0, changes: 0, held: 0, unchanged: 0, returns: 0, discrepancies: [], discrepancyCount: 0,
    coverage: catalogCoverage([], []), errors: [],
  };
  const fetcher = options.fetcher ?? makeFetcher();
  let updates: Update[] = [];
  try {
    const state = await readState(db);
    report.coverage = catalogCoverage(state.rows, state.traces);
    const policy = parseSourcePolicy(options.policy);
    if (!policy.sources.length) throw new Error("利用条件を確認済みの公開取得元が設定されていません。");
    const known = new Map(state.rows.map(row => [searchKey(row.name), row]));
    const revisitSlot = Math.floor(Date.parse(startedAt) / 86400000) % 31;
    const traces = new Map(state.traces.map(trace => [trace.id, trace]));
    const claims: Claim[] = [];
    const hosts = new Map<string, typeof policy.sources>();
    for (const source of policy.sources) {
      if (source.bootstrapOnly && mode !== "bootstrap") continue;
      const hostname = new URL(source.url).origin;
      hosts.set(hostname, [...(hosts.get(hostname) ?? []), source]);
    }
    const results = await Promise.all(Array.from(hosts.values(), async sources => {
      const group = [];
      for (const source of sources) {
        group.push(await acquireSource(source, fetcher, {
          limit: options.detailLimit,
          knownName: name => known.has(searchKey(name)),
          detailPriority: claim => {
            const row = known.get(searchKey(claim.name));
            return source.adapter === "premium-guide" && claim.category === "unknown" ? 4 :
              claim.category === "permanent" && row?.steps == null ? 3 :
              row?.steps == null ? 2 : row.category === "unknown" ? 1 : 0;
          },
          knownDetail: claim => {
            if (mode === "bootstrap") return false;
            const row = known.get(searchKey(claim.name));
            if (!row) return false;
            const trace = traces.get(row.id);
            if (source.adapter === "premium-guide" && claim.category === "unknown") {
              return Boolean(trace?.proofs.some(proof => proof.event === "withdrawal" && proof.url === claim.detail));
            }
            const incomplete = row.release_date === null || row.steps === null || row.category === "unknown";
            const slot = createHash("sha256").update(row.id).digest()[0] % 31;
            if (incomplete && slot === revisitSlot) return false;
            return Boolean(trace?.proofs.some(proof => proof.publisher === source.publisher && proof.url === claim.detail));
          },
        }));
      }
      return group;
    }));
    for (const acquired of results.flat()) {
      report.sources.push(acquired.result);
      const today = jpDate(new Date(startedAt));
      claims.push(...acquired.claims.filter(row => row.date === null || row.date <= today));
    }
    const result = reconcile(claims, state.rows, state.traces, mode);
    const tracesNext = new Map(state.traces.map(trace => [trace.id, trace]));
    for (const change of result.updates) if (change.trace) tracesNext.set(change.id, change.trace);
    report.observed = result.observed;
    report.returns = result.returns;
    report.discrepancyCount = result.discrepancies.length;
    report.discrepancies = result.discrepancies.slice(0, 120);
    updates = result.updates;
    const sourcesOk = report.sources.some(source => source.status !== "failed");
    if (!sourcesOk) throw new Error("すべての取得元で取得に失敗しました。");
    if (db && options.imageLimit) updates = await attachImages(policy, state.rows, updates, db, options.imageLimit, fetcher, report);
    if (db) {
      // Classification changes use a separate compare-and-update RPC so the
      // same transaction can record the evidence and preserve the owned copies.
      for (const [rpc, batch] of [
        ["tsum_native_reclassify", updates.filter(row => row.categoryChangeFrom)],
        ["tsum_native_apply", updates.filter(row => !row.categoryChangeFrom)],
      ] as const) {
        for (let offset = 0; offset < batch.length; offset += 120) {
          const { data, error } = await db.rpc(rpc, {
            run_id: crypto.randomUUID(), source: `公開資料からの取得 · ${report.id}`, entries: batch.slice(offset, offset + 120),
          });
          if (error) {
            report.errors.push(`${rpc} · 保存に失敗（${offset + 1}件目から）· ${error.message}`);
            break;
          }
          report.additions += data.added;
          report.changes += data.changed;
          report.held += data.held;
          report.unchanged += data.skipped;
        }
      }
      const persisted = await readState(db);
      report.coverage = catalogCoverage(persisted.rows, persisted.traces);
    } else {
      report.coverage = catalogCoverage(projectedCatalog(state.rows, updates), Array.from(tracesNext.values()));
    }
    report.status = report.errors.length || report.sources.some(source => source.status !== "ok") ? "partial" : "success";
  } catch (error) {
    report.errors.push(error instanceof Error ? error.message : "自動取得エラー");
    if (db) {
      await db.rpc("tsum_sync_failure", { run_id: report.id, source: "公開資料からの取得", message: report.errors.join(" / ") });
    }
  }
  if (db) {
    const { error } = await db.rpc("tsum_native_log", { run_id: report.id, report });
    if (error) {
      report.errors.push(`取得履歴の記録に失敗 · ${error.message}`);
      if (report.status === "success") report.status = "partial";
    }
  }
  return { report, entries: updates };
}
