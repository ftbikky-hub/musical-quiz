import { createHash } from "node:crypto";
import type { SupabaseClient } from "@supabase/supabase-js";
import { jpDate, type Tsum } from "../model.ts";
import { tsumExclusion } from "../exclusions.ts";
import { acquireSource, makeFetcher, parseSourcePolicy } from "./acquire.ts";
import { identityKey as searchKey } from "./html.ts";
import { readImageRecords, syncPrivateImages } from "./private-images.ts";
import { catalogCoverage, projectedCatalog, reconcile } from "./reconcile.ts";
import type { AcquisitionReport, Claim, Trace, Update } from "./types.ts";

type StoredTrace = { id: string; skill_max: number | null; last_return: string | null; proofs: Trace["proofs"]; conflicts: string[] };
async function readState(db: SupabaseClient | null) {
  if (!db) return { rows: [] as Tsum[], traces: [] as Trace[] };
  const { data, error } = await db.rpc("tsum_native_master");
  if (error) throw new Error(error.message);
  return { rows: data.rows as Tsum[], traces: (data.traces as StoredTrace[]).map(row => ({
    id: row.id, skillMax: row.skill_max, lastReturn: row.last_return, proofs: row.proofs, conflicts: row.conflicts,
  })) };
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
  async function images(rows: Tsum[], newIds: Set<string>, policy: ReturnType<typeof parseSourcePolicy>) {
    if (!db) return;
    try {
      if (options.imageLimit) {
        const { errors, ...counts } = await syncPrivateImages(db, rows, newIds, policy, options.imageLimit, fetcher);
        report.imageSync = counts;
        report.errors.push(...errors);
      }
      report.coverage.images = (await readImageRecords(db)).filter(row => row.status === "stored").length;
    } catch (error) {
      report.errors.push(`画像の取得・保存 · ${error instanceof Error ? error.message : "処理に失敗しました。"}`);
    }
  }
  try {
    const state = await readState(db);
    report.coverage = catalogCoverage(state.rows, state.traces);
    const policy = parseSourcePolicy(options.policy);
    if (mode === "images") {
      if (!db) throw new Error("画像取得には本人専用ストレージへの管理接続が必要です。");
      if (!policy.imageCatalog && !policy.images.length) throw new Error("画像に利用できる取得元が設定されていません。");
      await images(state.rows, new Set(), policy);
    } else {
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
            knownName: name => !!tsumExclusion(name) || known.has(searchKey(name)),
            detailPriority: claim => {
              const row = known.get(searchKey(claim.name));
              return source.adapter === "premium-guide" && claim.category === "unknown" ? 4 :
                claim.category === "permanent" && row?.steps == null ? 3 :
                row?.steps == null ? 2 : row.category === "unknown" ? 1 : 0;
            },
            knownDetail: claim => {
              if (tsumExclusion(claim.name)) return true;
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
        const existingIds = new Set(state.rows.map(row => row.id));
        const newIds = new Set(persisted.rows.filter(row => !existingIds.has(row.id)).map(row => row.id));
        await images(persisted.rows, newIds, policy);
      } else {
        report.coverage = catalogCoverage(projectedCatalog(state.rows, updates), Array.from(tracesNext.values()));
      }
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
