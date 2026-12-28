import { createHash } from "node:crypto";
import { categories, type Category, type Tsum } from "../model.ts";
import { tsumExclusion } from "../exclusions.ts";
import type { AcquisitionReport, Claim, Proof, Trace, Update } from "./types.ts";
import { identityKey as searchKey } from "./html.ts";

function independent(claims: Claim[]) {
  return new Set(claims.map(row => row.publisher)).size;
}

function choose<K extends keyof Claim>(group: Claim[], field: K, absent: Claim[K], conflicts: string[], acceptDirect = false) {
  const relevant = group.filter(row => row.event !== "return" && row[field] !== null && row[field] !== "unknown");
  const values = new Map<string, Claim[]>();
  for (const claim of relevant) {
    const k = JSON.stringify(claim[field]);
    const matches = values.get(k) ?? [];
    matches.push(claim);
    values.set(k, matches);
  }
  if (values.size > 1) {
    conflicts.push(field);
    return absent;
  }
  const only = values.values().next().value;
  if (only && (acceptDirect || only.some(row => row.authority === "official") || independent(only) >= 2)) return only[0][field];
  return absent;
}

const proofOf = ({ source, publisher, url, event, date, category, steps, level, collectionOrder, skillDetail }: Claim): Proof =>
  ({ source, publisher, url, event, date, category, steps, level, collectionOrder, ...(skillDetail ? { skillDetail } : {}) });

export function catalogCoverage(rows: Tsum[], traces: Trace[]): AcquisitionReport["coverage"] {
  const category = Object.fromEntries(Object.keys(categories).map(key => [key, 0])) as Record<Category, number>;
  const byId = new Map(traces.map(trace => [trace.id, trace]));
  const coverage = { count: rows.length, category, dated: 0, level: 0, steps: 0, images: 0, corroborated: 0 };
  for (const row of rows) {
    category[row.category]++;
    if (row.release_date !== null) coverage.dated++;
    if (row.steps !== null || byId.get(row.id)?.skillMax != null) coverage.level++;
    if (row.steps !== null) coverage.steps++;
    const proofs = byId.get(row.id)?.proofs ?? [];
    if (new Set(proofs.filter(proof => proof.event !== "return").map(proof => proof.publisher)).size >= 2) coverage.corroborated++;
  }
  return coverage;
}

export function reconcile(claims: Claim[], current: Tsum[], traces: Trace[], mode: AcquisitionReport["mode"]) {
  const byName = new Map<string, Tsum>();
  const aliases = new Map<string, Tsum[]>();
  const prior = new Map(traces.map(record => [record.id, record]));
  const discrepancies: AcquisitionReport["discrepancies"] = [];
  const joined = new Map<string, { prior?: Tsum; rows: Claim[] }>();
  for (const row of current) {
    byName.set(searchKey(row.name), row);
    for (const name of row.aliases) {
      const k = searchKey(name);
      const matches = aliases.get(k) ?? [];
      if (!matches.includes(row)) matches.push(row);
      aliases.set(k, matches);
    }
  }
  for (const claim of claims) {
    if (tsumExclusion(claim.name)) continue;
    const k = searchKey(claim.name);
    const exact = byName.get(k);
    const alias = aliases.get(k) ?? [];
    if (!exact && alias.length > 1) {
      discrepancies.push({ name: claim.name, reason: "別名が複数のツムに一致しました。", urls: [claim.url] });
      continue;
    }
    const existing = exact ?? alias[0];
    const id = existing?.id ?? "jp-" + createHash("sha256").update(k).digest("hex").slice(0, 24);
    const group = joined.get(id) ?? { prior: existing, rows: [] };
    group.rows.push(claim);
    joined.set(id, group);
  }
  const updates: Update[] = [];
  let returns = 0;
  for (const [id, group] of joined) {
    const { prior: existing, rows } = group;
    const leading = rows.find(row => row.event === "debut" && row.authority === "official") ??
      rows.find(row => row.event === "catalog") ?? rows[0];
    const name = existing?.name ?? leading.name;
    const appearances = rows.filter(row => row.event === "return");
    const identity = rows.filter(row => row.event !== "return");
    const sources = Array.from(new Set(rows.map(row => row.url)));
    if (appearances.length) returns++;
    if (!existing) {
      const canAdd = leading.event === "debut" && leading.authority === "official" ||
        independent(identity) >= 2 || (mode === "bootstrap" && identity.some(row => row.event === "catalog" && row.source === "japanese-tsum-index"));
      if (!canAdd) {
        discrepancies.push({ name, reason: identity.length === 0 ? "復活情報のみで初登場を確認できません。" :
          "新規登録に必要な出典の照合が待機中です。", urls: sources });
        continue;
      }
    }
    const oldTrace = prior.get(id);
    const previousClaims: Claim[] = oldTrace?.proofs.map(proof => ({
      ...proof, name, authority: proof.publisher === "line-disney" ? "official" : "reference", detail: null,
    })) ?? [];
    const evidence = [...previousClaims, ...identity];
    const conflicts: string[] = [];
    const reviewedTypos = (oldTrace?.proofs ?? []).flatMap(proof =>
      proof.source === "reviewed-release-date" && proof.date === existing?.release_date && proof.rejectedDebut ?
        [proof.rejectedDebut] : []);
    const dateEvidence = evidence.filter(row => row.event !== "availability" && row.event !== "withdrawal" &&
      !reviewedTypos.some(typo => typo.url === row.url && typo.date === row.date));
    const dated = choose(dateEvidence, "date", null, conflicts, true);
    // The current roster is compared with other evidence. Old roster snapshots
    // stay in the trace but cannot classify a row based on an outdated listing.
    const categoryEvidence = [...previousClaims.filter(row => row.event !== "availability"), ...identity];
    const live = rows.filter(row => row.event === "availability" && row.category !== "unknown");
    const withdrawal = rows.find(row => row.event === "withdrawal" && row.category === "limited");
    const savedWithdrawal = existing?.category === "limited" &&
      previousClaims.some(row => row.event === "withdrawal" && row.category === "limited");
    const confirmedWithdrawal = withdrawal && live.every(row => row.category === "limited");
    const liveCategory = choose(live, "category", "unknown", [], false);
    const withdrawn = confirmedWithdrawal || savedWithdrawal && live.every(row => row.category === "limited");
    const category = withdrawn ? "limited" : liveCategory !== "unknown" ? liveCategory :
      choose(categoryEvidence, "category", "unknown", conflicts, true);
    const categoryChangeFrom = existing && existing.category !== "unknown" && existing.category !== category &&
      (existing.category === "permanent" && confirmedWithdrawal || liveCategory !== "unknown") ? existing.category : undefined;
    const stepTables = evidence.filter(row => row.skillDetail);
    const steps = choose(stepTables.length ? stepTables : evidence, "steps", null, conflicts, true);
    // The catalog effect table can contain six generic rows for a three-level
    // Tsum. Confirmed growth stages take precedence over that display table.
    const levelEvidence = stepTables.length ? stepTables :
      evidence.filter(row => row.source !== "japanese-tsum-index");
    const level = choose(levelEvidence, "level", null, conflicts, true);
    const collectionOrder = choose(evidence, "collectionOrder", null, conflicts, true);
    if (existing?.release_date && dated && existing.release_date !== dated) conflicts.push("登録済みの初登場日");
    if (existing && existing.category !== "unknown" && category !== "unknown" && existing.category !== category && !categoryChangeFrom) {
      conflicts.push("登録済みの分類");
    }
    if (existing?.steps && steps && JSON.stringify(existing.steps) !== JSON.stringify(steps)) conflicts.push("登録済みの育成必要数");
    if (existing?.collection_order && collectionOrder && existing.collection_order !== collectionOrder) conflicts.push("登録済みの図鑑順");
    if (level !== null && steps !== null && steps.length + 1 !== level) conflicts.push("スキル上限と必要体数の不整合");
    if (oldTrace?.skillMax != null && level !== null && oldTrace.skillMax !== level) conflicts.push("登録済みのスキル上限");
    const normalizedConflicts = conflicts.map(field => ({
      date: "初登場日", category: "分類", steps: "各段階の育成必要数", level: "スキル上限", collectionOrder: "図鑑順",
    }[field] ?? field));
    if (normalizedConflicts.length) discrepancies.push({ name, reason: `確認待ち · ${normalizedConflicts.join("、")}`, urls: sources });
    const safeSteps = steps !== null && (level === null || steps.length + 1 === level) &&
      (stepTables.length > 0 || oldTrace?.skillMax == null || steps.length + 1 === oldTrace.skillMax) ? steps : null;
    const allProofs = [...(oldTrace?.proofs ?? []), ...rows.map(proofOf)];
    const uniqueProofs = Array.from(new Map(allProofs.map(item => [JSON.stringify(item), item])).values());
    // Prefer current evidence and retain the first known records from independent publishers.
    const newestByPublisher = new Map(uniqueProofs.filter(item => item.event !== "return").map(item => [item.publisher, item]));
    const currentAvailability = rows.filter(row => row.event === "withdrawal" || row.event === "availability").map(proofOf);
    const reviewedProofs = uniqueProofs.filter(item => ["reviewed-release-date", "user-provided-growth-review"].includes(item.source));
    const keepProofs = Array.from(new Map([...reviewedProofs, ...currentAvailability, ...newestByPublisher.values(), ...uniqueProofs.slice(-24)]
      .map(item => [JSON.stringify(item), item])).values()).slice(0, 36);
    const lastReturn = [...appearances.flatMap(row => row.date ? [row.date] : []), ...(oldTrace?.lastReturn ? [oldTrace.lastReturn] : [])].sort().at(-1) ?? null;
    const knownSteps = existing?.steps ?? safeSteps;
    const trace = { id, skillMax: knownSteps !== null ? knownSteps.length + 1 : oldTrace?.skillMax ?? level,
      lastReturn, proofs: keepProofs, conflicts: normalizedConflicts };
    updates.push({
      id, name, aliases: existing?.aliases ?? Array.from(new Set(rows.map(row => row.name).filter(alias => alias !== name))).slice(0, 40),
      category: existing && existing.category !== "unknown" && !categoryChangeFrom ? existing.category : category,
      ...(categoryChangeFrom ? { categoryChangeFrom, updated_at: existing?.updated_at } : {}),
      release_date: existing?.release_date ?? dated, collection_order: existing?.collection_order ?? collectionOrder,
      steps: knownSteps, display_rule: existing?.display_rule ?? null, source_url: existing?.source_url ?? leading.url,
      evidence: existing?.evidence ?? sources.join(" ").slice(0, 2000),
      image_url: existing?.image_url ?? null, image_license: existing?.image_license ?? null, trace,
    });
  }
  if (mode === "bootstrap") {
    const indexByPublisher = new Map<string, Set<string>>();
    for (const row of claims) {
      if (row.event !== "catalog" || row.detail === null || tsumExclusion(row.name)) continue;
      const set = indexByPublisher.get(row.publisher) ?? new Set();
      set.add(searchKey(row.name));
      indexByPublisher.set(row.publisher, set);
    }
    const full = Array.from(indexByPublisher).filter(([, names]) => names.size >= 20);
    if (full.length > 1) {
      for (const group of joined.values()) {
        const name = group.prior?.name ?? group.rows[0].name;
        const k = searchKey(name);
        const present = full.filter(([, names]) => names.has(k));
        if (present.length && present.length < full.length) discrepancies.push({ name,
          reason: `一覧掲載差 · ${full.filter(([, names]) => !names.has(k)).map(([publisher]) => publisher).join("、")}`,
          urls: Array.from(new Set(group.rows.map(row => row.url))) });
      }
    }
  }
  return { updates, discrepancies, returns, observed: joined.size };
}

export function projectedCatalog(original: Tsum[], updates: Update[]) {
  const rows = new Map(original.map(row => [row.id, row]));
  for (const change of updates) rows.set(change.id, change);
  return Array.from(rows.values());
}
