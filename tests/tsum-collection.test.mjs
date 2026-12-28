import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { test } from "node:test";
import { randomUUID } from "node:crypto";
import { PGlite } from "@electric-sql/pglite";
import { fetchCatalogFeed, parseCatalog } from "../lib/tsum-collection/catalog.ts";
import { binomialTail, evaluate, pickupTail, simulateExclusions } from "../lib/tsum-collection/gacha.ts";
import { applyProgress, collectionTotals, compareRelease, emptyWallet, maxCopies, playStats, searchKey, skillAt, skillLabel,
  skillOptions, skillPercentChoices } from "../lib/tsum-collection/model.ts";

const match = (actual, expected, epsilon = 1e-9) => assert.ok(Math.abs(actual - expected) < epsilon, `${actual} vs ${expected}`);
const row = (id, name, extra = {}) => ({
  id, name, aliases: [], category: "permanent", release_date: "2026-03-15", collection_order: null,
  steps: [1, 2, 4, 8, 20], display_rule: "floor", source_url: "https://source.example/tsum",
  evidence: null, image_url: null, image_license: null, ...extra,
});
const progress = copies => ({ copies, favorite: false, target: null, tickets: 0 });

test("growth steps, rounding, unentered and nonstandard maxima are distinct", () => {
  const example = row("example", "育成計算の例");
  assert.equal(maxCopies(example.steps), 36);
  assert.equal(skillLabel(example, 3), "SL2 50%");
  assert.equal(skillLabel(example, 4), "SL3 0%");
  assert.equal(skillLabel(example, 14), "SL4 75%");
  assert.equal(skillLabel(example, 36), "SL6 MAX");
  assert.equal(skillLabel(example, null), "未入力");
  assert.equal(skillLabel(example, 0), "未所持");
  assert.equal(skillLabel(row("one", "SL1上限", { steps: [] }), 1), "SL1 MAX");
  assert.equal(skillLabel(row("unknown", "未確定", { steps: null }), 1), "SL1 0%");
  const custom = row("custom", "SL2上限", { steps: [6], display_rule: [[0, 17, 33, 50, 67, 83]] });
  assert.equal(skillAt(custom, 2).percent, 17);
  assert.equal(skillAt({ ...custom, display_rule: "floor" }, 2).percent, 16);
  assert.equal(skillLabel({ ...custom, display_rule: null }, 2), "SL1 約16%");
  assert.equal(skillOptions(custom, 1).find(o => o.percent === 50).copies, 4);
  assert.equal(searchKey(" Ａ スティッチ＋ "), "aすてぃっち+");
  const partial = [example, row("waiting", "未入力"), row("unknown", "不明", { steps: null, display_rule: null }),
    row("limited", "限定", { category: "limited" }), row("plus", "プラス", { category: "plus" })];
  assert.deepEqual(collectionTotals(partial, { example: progress(3) }, "permanent"),
    { count: 3, entered: 1, maxed: 0, unknown: 1, lower: 33, upper: 69 });
});

test("Lady's in-game SL5 66% reverses to 24 copies and follows both step buttons", () => {
  const lady = row("lady", "レディ", { steps: [2, 3, 4, 6, 12] });
  const fromPercent = skillPercentChoices(lady, 5).find(choice => choice.percent === 66);
  assert.deepEqual(fromPercent?.copies, [24]);
  assert.equal(skillLabel(lady, 24), "SL5 66%");
  assert.equal(maxCopies(lady.steps), 28);
  assert.equal(collectionTotals([lady], { lady: progress(24) }).lower, 4);
  assert.equal(collectionTotals([lady], { lady: progress(24) }).upper, 4);
  const incremented = applyProgress(lady, progress(24), { type: "delta", amount: 1 });
  assert.equal(skillLabel(lady, incremented.copies), "SL5 75%");
  assert.equal(collectionTotals([lady], { lady: incremented }).upper, 3);
  assert.equal(applyProgress(lady, incremented, { type: "delta", amount: -1 }).copies, 24);
  assert.equal(skillLabel(lady, applyProgress(lady, progress(27), { type: "delta", amount: 1 }).copies), "SL6 MAX");
  assert.deepEqual(skillPercentChoices(lady, 6), [{ percent: 100, copies: [28], estimated: false, max: true }]);
});

test("SL and percentage group candidates without picking a copy count", () => {
  const repeated = row("repeated", "同じ進捗率", { steps: [3], display_rule: [[0, 33, 33]] });
  assert.deepEqual(skillPercentChoices(repeated, 1), [
    { percent: 0, copies: [1], estimated: false, max: false },
    { percent: 33, copies: [2, 3], estimated: false, max: false },
  ]);
  const unknown = row("unknown", "育成数不明", { steps: null, display_rule: null });
  assert.deepEqual(skillPercentChoices(unknown, 1), [{ percent: 0, copies: [1], estimated: false, max: false }]);
});

test("fixed odds and finite stock match independently calculated probabilities", () => {
  match(binomialTail(40, 7, 1 / 26), 0.000756, 0.00002);
  match(pickupTail(15, 3, 2, 2), 3 / 105);
  assert.equal(binomialTail(0, 0, 0), 1);
  assert.equal(binomialTail(10, 1, 0), 0);
  assert.equal(binomialTail(7, 7, 1), 1);
  assert.equal(binomialTail(6, 7, 1), 0);
  assert.equal(pickupTail(15, 3, 15, 4), 0);
  const catalog = new Map(Array.from({ length: 26 }, (_, i) => [String(i), row(String(i), `例${i}`)]));
  const account = { wallet: { ...emptyWallet, tickets: 6 }, progress: { "0": progress(1) } };
  const plan = { target: "0", goal: 8, kind: "select", model: "equal", price: 30000,
    budget: 1200000, excludes_max: false, members: Array.from(catalog.keys(), id => ({ id, stock: 1, weight: null })) };
  const result = evaluate(plan, account, catalog, 0);
  assert.equal(result.needed, 7);
  assert.equal(result.average, 5460000);
  assert.equal(evaluate(plan, account, catalog, 6).needed, 1);
  assert.equal(evaluate(plan, { ...account, progress: { "0": progress(null) } }, catalog, 0), null);
  assert.equal(evaluate({ ...plan, budget: 0 }, account, catalog, 0).chance, 0);
  assert.equal(evaluate({ ...plan, members: [] }, account, catalog, 0).chance, null);
  assert.equal(evaluate({ ...plan, members: plan.members.slice(1) }, account, catalog, 0).chance, 0);
  assert.equal(evaluate({ ...plan, model: "weighted" }, account, catalog, 0).chance, null);
  assert.equal(evaluate({ ...plan, excludes_max: true }, { ...account, progress: { "0": progress(36) } }, catalog, 0).chance, 1);
  assert.equal(simulateExclusions({ ...plan, excludes_max: true }, account, catalog), null);
  const simulated = simulateExclusions({ ...plan, members: plan.members.slice(0, 2), excludes_max: true },
    { ...account, progress: { "0": progress(1), "1": progress(35) } }, catalog, () => 0.8);
  assert.equal(simulated.successes, simulated.trials);
});

test("source format validation and coin efficiency retain unknown data", () => {
  assert.equal(parseCatalog(JSON.stringify([row("new", "新規", { steps: null, display_rule: null })]), "json")[0].steps, null);
  assert.equal(parseCatalog('id,name,source_url,steps\r\ntest,"名,前",https://source.example/,"[1,2]"\r\n', "csv")[0].name, "名,前");
  assert.throws(() => parseCatalog(JSON.stringify([row("a","ツム"), row("b","つむ")]), "json"), /重複/);
  assert.throws(() => parseCatalog(JSON.stringify([row("a","例",{ image_url: "https://source.example/tsum.png" })]), "json"), /利用許諾/);
  assert.throws(() => parseCatalog(JSON.stringify([row("a","例",{ display_rule: [[0]] })]), "json"), /規則/);
  assert.equal(playStats([{ net: 500, seconds: 60, plays: 2 }, { net: 500, seconds: 120, plays: null }]).hourly, 20000);
  assert.equal(playStats([{ net: 500, seconds: 60, plays: 2 }, { net: 500, seconds: 120, plays: null }]).average, 250);
});

test("catalog acquisition honors robots and checks edition and licensing before returning data", async t => {
  const url = "https://source.example/catalog.json";
  let requests = [];
  const remote = { robots: "User-agent: *\nDisallow: /catalog.json", body: {} };
  t.mock.method(globalThis, "fetch", async (target, options) => {
    requests.push(String(target));
    assert.equal(options.redirect, "error");
    return String(target).endsWith("/robots.txt") ? new Response(remote.robots) : Response.json(remote.body);
  });
  await assert.rejects(fetchCatalogFeed(url), /許可されていません/);
  assert.deepEqual(requests, ["https://source.example/robots.txt"]);
  remote.robots = "User-agent: *\nAllow: /catalog.json";
  requests = [];
  await assert.rejects(fetchCatalogFeed(url), /利用許諾/);
  assert.deepEqual(requests, ["https://source.example/robots.txt", url]);
  remote.body = { schema: 1, edition: "JP", license: "test", license_url: "https://source.example/license", rows: [row("example","検証")] };
  assert.equal((await fetchCatalogFeed(url))[0].id, "example");
});

const migration = await readFile(new URL("../supabase/migrations/20261227162910_tsum_collection.sql", import.meta.url), "utf8");
const nativeMigration = await readFile(new URL("../supabase/migrations/20261227171728_tsum_native_sources.sql", import.meta.url), "utf8");
const mergeDuplicates = await readFile(new URL("../supabase/migrations/20261228100000_tsum_merge_duplicate_variants.sql", import.meta.url), "utf8");
const excludeSkillVariants = await readFile(new URL("../supabase/migrations/20261228110000_tsum_exclude_skill_variants.sql", import.meta.url), "utf8");
const reviewGrowth = await readFile(new URL("../supabase/migrations/20261228111000_tsum_reviewed_growth_requirements.sql", import.meta.url), "utf8");
const completeGrowth = await readFile(new URL("../supabase/migrations/20261228120000_tsum_complete_growth_catalog.sql", import.meta.url), "utf8");
const reviewDebuts = await readFile(new URL("../supabase/migrations/20261228130000_tsum_review_debut_dates.sql", import.meta.url), "utf8");
const owner = "00000000-0000-4000-8000-000000000001";
const second = "00000000-0000-4000-8000-000000000002";
const outsider = "00000000-0000-4000-8000-000000000003";
const roles = ["anon", "authenticated", "service_role"];

async function setup(db, defaults) {
  await db.exec(`create role anon; create role authenticated; create role service_role bypassrls;
    grant usage on schema public to anon, authenticated, service_role;
    create schema auth; create table auth.users(id uuid primary key);
    create schema storage; create table storage.buckets(id text primary key, name text, public boolean,
      file_size_limit bigint, allowed_mime_types text[]);
    create table storage.objects(bucket_id text, name text);
    alter table storage.objects enable row level security;
    grant usage on schema storage to anon, authenticated, service_role;
    grant select, insert on storage.objects to anon, authenticated, service_role;
    create policy fixture_other_buckets on storage.objects to anon, authenticated using (true) with check (true);
    create function auth.uid() returns uuid language sql stable as $$select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid$$;
    grant usage on schema auth to authenticated;
    create table public.existing_theater_feature(id integer primary key);
    grant select on public.existing_theater_feature to anon;
    insert into public.existing_theater_feature values(42);
    insert into auth.users values ('${owner}'),('${second}'),('${outsider}');`);
  if (defaults) await db.exec(`alter default privileges in schema public grant all on tables to anon,authenticated,service_role;
    alter default privileges in schema public grant execute on functions to anon,authenticated,service_role;`);
  await db.exec(migration);
  await db.exec(nativeMigration);
  await db.exec(await readFile(new URL("../supabase/migrations/20261228080600_tsum_box_reclassification.sql", import.meta.url), "utf8"));
  await db.exec(await readFile(new URL("../supabase/migrations/20261228090000_tsum_private_images.sql", import.meta.url), "utf8"));
  await db.exec(mergeDuplicates);
  await db.query("insert into tsum_private.owners values ($1),($2)", [owner, second]);
  await db.query("insert into tsum_private.image_owner(user_id) values ($1)", [owner]);
}

async function as(db, role, uid, callback) {
  await db.exec(`set role ${role}`);
  await db.query("select set_config('request.jwt.claim.sub',$1,false)", [uid ?? ""]);
  try { return await callback(); }
  finally { await db.exec("reset role"); }
}
const call = async (db, name, args = []) => (await db.query(`select public.${name}(${args.map((_, i) => "$" + (i + 1)).join(",")}) as value`, args)).rows[0].value;
const command = (kind, args) => ({ kind, id: randomUUID(), ...args });

test("release chronology separates proven dates, the index and documented later availability", async () => {
  const db = new PGlite();
  try {
    await setup(db, true);
    await db.exec(excludeSkillVariants);
    const oswald = row("oswald", "オズワルド", { release_date: null, collection_order: 3 });
    const alien = row("alien", "リトル・グリーン・メン", { release_date: null, collection_order: 1 });
    const colorful = row("colorful", "カラフルミッキー＆フレンズ〈セット〉", { release_date: "2023-01-04", collection_order: 2 });
    await as(db, "service_role", null, () => call(db, "tsum_import",
      [randomUUID(), colorful.source_url, [oswald, alien, colorful], false]));
    const finish = command("progress", { tsum_id: colorful.id, change: { type: "set", copies: 5 } });
    const state = await as(db, "authenticated", owner, () => call(db, "tsum_save", [finish]));
    await db.exec(reviewDebuts);
    await as(db, "service_role", null, async () => {
      const result = await call(db, "tsum_native_apply", [randomUUID(), colorful.source_url, [colorful]]);
      assert.equal(result.held, 1);
    });
    await as(db, "authenticated", owner, async () => {
      const catalog = (await call(db, "tsum_catalog")).rows;
      assert.deepEqual(await call(db, "tsum_state"), state);
      assert.equal(catalog.find(row => row.id === oswald.id).release_date, "2014-06-10");
      assert.equal(catalog.find(row => row.id === colorful.id).release_date, "2024-01-04");
      assert.equal(catalog.find(row => row.id === alien.id).release_date, null);
      assert.equal(catalog.find(row => row.id === alien.id).available_by, "2014-07-11");
      assert.deepEqual(catalog.toSorted((a, b) => compareRelease(a, b, 1)).map(row => row.id), [oswald.id, colorful.id, alien.id]);
      assert.deepEqual(catalog.toSorted((a, b) => compareRelease(a, b, -1)).map(row => row.id), [colorful.id, oswald.id, alien.id]);
      await assert.rejects(db.query("select payload from tsum_private.catalog_completion_backup"), /permission denied/);
    });
    await as(db, "authenticated", outsider, () => assert.rejects(call(db, "tsum_catalog"), /利用登録/));
  } finally {
    await db.close();
  }
});

test("a Tsum that cannot use skill tickets keeps its full gacha requirement", () => {
  const sporty = row("sporty", "スポーティーマックス", { steps: [1, 1, 1, 1, 1], category: "reward" });
  const plan = { target: sporty.id, goal: 6, price: 30000, budget: 120000, kind: "pickup", model: "equal",
    excludes_max: false, members: [{ id: sporty.id, stock: 5, weight: null }] };
  const account = { progress: { [sporty.id]: progress(1) }, wallet: { ...emptyWallet, tickets: 8 } };
  const result = evaluate(plan, account, new Map([[sporty.id, sporty]]), 4);
  assert.equal(result.used, 0);
  assert.equal(result.needed, 5);
  assert.equal(result.chance, 0);
});

test("the seven supplied growth sequences survive synchronization and drive the saved skill controls", async () => {
  const db = new PGlite();
  try {
    await setup(db, true);
    await db.exec(excludeSkillVariants);
    await db.exec(reviewGrowth);
    const sequences = [
      ["アブー", [1, 3, 5, 8, 12, 17]],
      ["ウサプー", [1, 3, 6]],
      ["かぼちゃミッキー", [1, 3, 7]],
      ["かぼちゃミニー", [1, 3, 7]],
      ["ほねほねプルート", [1, 3, 5]],
      ["シルバー", [1, 2, 4, 8, 16, 32]],
      ["スポーティーマックス", [1, 2, 3, 4, 5, 6]],
    ];
    const initial = sequences.map(([name], i) => row(`reviewed-${i}`, name, {
      category: "limited", steps: null, display_rule: null,
    }));
    const source = initial[0].source_url;
    await as(db, "service_role", null, () => call(db, "tsum_import", [randomUUID(), source, initial, false]));
    const save = (tsum, change) => call(db, "tsum_save", [command("progress", { tsum_id: tsum.id, change })]);
    const saved = await as(db, "authenticated", owner, () => save(initial[0], { type: "set", copies: 1 }));
    const readHistory = async () => (await db.query("select * from tsum_private.operations order by id")).rows;
    const history = await readHistory();
    await db.exec(completeGrowth);

    assert.deepEqual(await readHistory(), history);
    const { rows: [snapshot] } = await db.query(`select payload from tsum_private.catalog_completion_backup
      where payload ->> 'migration' = 'tsum_complete_growth_catalog'`);
    assert.equal(snapshot.payload.progress[0].copies, 1);
    assert.equal(snapshot.payload.operations[0].id, history[0].id);
    assert.equal(snapshot.payload.master.length, 7);
    const trace = { skillMax: 2, lastReturn: null, proofs: [], conflicts: [] };
    await as(db, "service_role", null, async () => {
      const rejected = await call(db, "tsum_native_apply", [randomUUID(), source,
        [{ ...initial[0], steps: [9], trace }]]);
      assert.equal(rejected.held, 1);
      const stale = await call(db, "tsum_native_apply", [randomUUID(), source,
        initial.map(tsum => ({ ...tsum, trace }))]);
      assert.equal(stale.changed, 0);
      assert.equal(stale.skipped, 7);
    });
    await as(db, "authenticated", owner, async () => {
      assert.deepEqual(await call(db, "tsum_state"), saved);
      const catalog = await call(db, "tsum_catalog");
      const traces = (await call(db, "tsum_native_status")).traces;
      for (const [name, thresholds] of sequences) {
        const tsum = catalog.rows.find(item => item.name === name);
        const cap = thresholds.at(-1);
        assert.equal(maxCopies(tsum.steps), cap, name);
        assert.equal(traces.find(item => item.id === tsum.id).skill_max, thresholds.length, name);
        assert.equal(tsum.display_rule, null, name);
        for (const [i, copies] of thresholds.entries()) {
          const level = i + 1;
          const percent = level === thresholds.length ? 100 : 0;
          assert.deepEqual(skillPercentChoices(tsum, level).find(option => option.percent === percent).copies, [copies], name);
          assert.equal(skillAt(tsum, copies).level, level, name);
        }
        const maxed = await save(tsum, { type: "max" });
        assert.equal(maxed.progress[tsum.id].copies, cap, name);
        const decremented = await save(tsum, { type: "delta", amount: -1 });
        assert.equal(cap - decremented.progress[tsum.id].copies, 1, name);
        const incremented = await save(tsum, { type: "delta", amount: 1 });
        assert.equal(skillAt(tsum, incremented.progress[tsum.id].copies).max, true, name);
      }
      const pooh = catalog.rows.find(tsum => tsum.name === "ウサプー");
      assert.deepEqual(skillPercentChoices(pooh, 2).find(option => option.percent === 66).copies, [5]);
      assert.equal(skillLabel(pooh, 5), "SL2 約66%");
    });
  } finally {
    await db.close();
  }
});

test("skill-only variants cannot return through file imports or RPC, and reviewed growth preserves user data", async () => {
  const db = new PGlite();
  try {
    await setup(db, false);
    const invalid = row("valentine-mickey", "バレンタイン ミッキー", { category: "unknown", steps: null, display_rule: null });
    const dolly = row("valentine-donald", "バレンタインドナルド", { category: "unknown", steps: null, display_rule: null });
    const minnie = row("valentine-minnie", "バレンタインミニー");
    const rabbit = row("brer", "うさぎどん", { category: "limited", steps: null, display_rule: null });
    const max = row("sporty", "スポーティーマックス", { category: "reward", steps: null, display_rule: null });
    const magnify = row("growth", "クリスマスプルート", { category: "limited", steps: null, display_rule: null });
    const excluded = { ...invalid, name: "バレンタインミッキー" };
    await as(db, "service_role", null, () => call(db, "tsum_import",
      [randomUUID(), minnie.source_url, [excluded, dolly, minnie, rabbit, max, magnify], false]));
    await as(db, "authenticated", owner, () => call(db, "tsum_save",
      [command("progress", { tsum_id: minnie.id, change: { type: "set", copies: 5 } })]));
    const before = await as(db, "authenticated", owner, () => call(db, "tsum_state"));
    await db.exec(excludeSkillVariants);
    await db.exec(reviewGrowth);

    assert.throws(() => parseCatalog(JSON.stringify([invalid]), "json"), /特殊ツム/);
    assert.throws(() => parseCatalog("id,name,source_url\nold,バレンタインドナルド,https://example.com", "csv"), /特殊ツム/);
    assert.throws(() => parseCatalog(JSON.stringify([{ ...minnie, aliases: [dolly.name] }]), "json"), /特殊ツム/);
    for (const role of roles) await assert.rejects(as(db, role, owner, () =>
      db.query("select payload from tsum_private.catalog_completion_backup")), /permission denied/);
    const snapshot = await db.query("select payload from tsum_private.catalog_completion_backup");
    assert.equal(snapshot.rows[0].payload.progress[0].copies, 5);
    assert.equal(snapshot.rows[0].payload.operations.length, 1);

    await as(db, "service_role", null, async () => {
      await assert.rejects(call(db, "tsum_native_apply", [randomUUID(), minnie.source_url, [invalid]]), /tsum_no_skill_only_variants/);
      const conflict = await call(db, "tsum_import", [randomUUID(), minnie.source_url, [{ ...magnify, steps: [5] }], false]);
      assert.equal(conflict.held, 1);
      const unknown = { ...magnify, trace: { skillMax: 6, lastReturn: null, proofs: [], conflicts: [] } };
      await call(db, "tsum_native_apply", [randomUUID(), minnie.source_url, [unknown]]);
    });
    await as(db, "authenticated", owner, async () => {
      await assert.rejects(call(db, "tsum_import",
        [randomUUID(), minnie.source_url, [{ ...dolly, name: "新規ツム", aliases: [dolly.name] }], true]), /tsum_no_skill_only_variants/);
      const catalog = await call(db, "tsum_catalog");
      assert.equal(catalog.rows.length, 4);
      assert.equal(collectionTotals(catalog.rows, before.progress).count, 4);
      assert.deepEqual(await call(db, "tsum_state"), before);
      const trace = (await call(db, "tsum_native_status")).traces;
      assert.equal(trace.find(item => item.id === rabbit.id).skill_max, 1);
      assert.equal(trace.find(item => item.id === magnify.id).skill_max, 3);
      assert.equal(trace.find(item => item.id === max.id).skill_max, null);
      assert.deepEqual(catalog.rows.find(row => row.id === rabbit.id).steps, []);
      const holiday = catalog.rows.find(row => row.id === magnify.id);
      assert.deepEqual(holiday.steps, [2, 3]);
      assert.equal(skillLabel(holiday, 2), "SL1 50%");
      assert.equal(skillLabel(holiday, 4), "SL2 約33%");
      assert.equal(applyProgress(holiday, progress(4), { type: "delta", amount: -1 }).copies, 3);
      assert.equal(applyProgress(holiday, progress(4), { type: "max" }).copies, 6);
    });
  } finally {
    await db.close();
  }
});

test("merge two duplicate variants and preserve explicit unowned progress and old-name searches", async () => {
  const db = new PGlite();
  try {
    await setup(db, false);
    const unverified = { category: "unknown", steps: null, display_rule: null, release_date: null };
    const former = [
      row("magnifico-old", "マグニフィコ", { ...unverified, collection_order: 825 }),
      row("stitch-old", "スティッチ（変身）", { ...unverified, collection_order: 1000 }),
    ];
    const official = [
      row("magnifico", "マグニフィコ王", { category: "limited", release_date: "2024-11-01" }),
      row("stitch-hero", "ヒーロースタイルスティッチ〈変身〉", { category: "limited", release_date: "2026-06-01" }),
    ];
    const regular = row("stitch", "スティッチ");
    const path = "a".repeat(64) + ".webp";
    await as(db, "service_role", null, async () => {
      await call(db, "tsum_import", [randomUUID(), regular.source_url, [...former, ...official, regular], false]);
      await call(db, "tsum_image_write", [[former[1], official[1]].map(tsum => ({
        id: tsum.id, status: "stored", object_path: path, source_page: tsum.source_url,
        source_image: "https://source.example/thumb.webp", terms: "https://source.example/about", basis: "試験用",
      }))]);
    });
    const op = command("progress", { tsum_id: former[1].id, change: { type: "set", copies: 0 } });
    await as(db, "authenticated", owner, () => call(db, "tsum_save", [op]));
    await db.exec(mergeDuplicates);
    await db.exec(mergeDuplicates);

    await as(db, "authenticated", owner, async () => {
      const { rows } = await call(db, "tsum_catalog");
      assert.equal(rows.length, 3);
      assert.equal(rows.find(tsum => tsum.id === regular.id).category, "permanent");
      for (const [index, old] of former.entries()) {
        const results = rows.filter(tsum => [tsum.name, ...tsum.aliases]
          .some(name => searchKey(name).includes(searchKey(old.name))));
        assert.deepEqual(results.map(tsum => tsum.id), [official[index].id]);
        assert.equal(results[0].collection_order, old.collection_order);
      }
      const saved = await call(db, "tsum_state");
      assert.deepEqual(saved.progress, { [official[1].id]: progress(0) });
      assert.equal(await call(db, "tsum_image_object", [official[1].id]), path);
      const history = await db.query("select tsum_id from tsum_private.operations where id = $1", [op.id]);
      assert.equal(history.rows[0].tsum_id, official[1].id);
    });
    await as(db, "service_role", null, async () => {
      const run = await call(db, "tsum_import", [randomUUID(), regular.source_url, former, false]);
      assert.equal(run.held, 2);
      assert.equal(run.added, 0);
    });
  } finally {
    await db.close();
  }
});

for (const defaults of [false, true]) test(`Tsum migration, transactional operations and RLS (old default grants ${defaults})`, async () => {
  const db = new PGlite();
  try {
    await setup(db, defaults);
    const denied = /permission denied|insufficient_privilege|利用登録/;
    await as(db, "anon", null, async () => {
      assert.equal((await db.query("select id from public.existing_theater_feature")).rows[0].id, 42);
      await assert.rejects(call(db, "tsum_state"), denied);
      await assert.rejects(call(db, "tsum_catalog"), denied);
      await assert.rejects(call(db, "tsum_native_status"), denied);
      await assert.rejects(call(db, "tsum_image_records"), denied);
      await assert.rejects(call(db, "tsum_image_object", ["example"]), denied);
      await assert.rejects(db.query("select * from tsum_private.progress"), denied);
    });
    const perms = (await db.query("select relrowsecurity from pg_class where relnamespace='tsum_private'::regnamespace and relkind='r'")).rows;
    assert.equal(perms.length, 13);
    assert.ok(perms.every(p => p.relrowsecurity));
    for (const role of roles) {
      const { rows: [acl] } = await db.query(`select has_function_privilege($1,'public.tsum_save(jsonb)','execute') as save,
        has_function_privilege($1,'public.tsum_import(uuid,text,jsonb,boolean)','execute') as import`, [role]);
      assert.equal(acl.save, role === "authenticated");
      assert.equal(acl.import, role !== "anon");
      const { rows: [nativeAcl] } = await db.query("select has_function_privilege($1,'public.tsum_native_reclassify(uuid,text,jsonb)','execute') as apply", [role]);
      assert.equal(nativeAcl.apply, role === "service_role");
    }
    const first = row("example", "育成テスト", { aliases: ["別名テスト"] });
    const pending = row("pending", "未確定テスト", { category: "unknown", steps: null, display_rule: null });
    await as(db, "service_role", null, async () => {
      const run = randomUUID();
      const imported = await call(db, "tsum_import", [run, first.source_url, [first, pending], false]);
      const path = "a".repeat(64) + ".webp";
      assert.equal(await call(db, "tsum_image_write", [[{ id: first.id, status: "stored", object_path: path,
        source_page: first.source_url, source_image: "https://source.example/thumb.webp", terms: "https://source.example/about",
        basis: "本人向けの検証画像" }]]), 1);
      assert.equal(await call(db, "tsum_image_write", [[{ id: first.id, status: "failed", reason: "再試行" }]]), 0);
      await db.query("insert into storage.objects values ('tsum-private-thumbnails',$1),('tsum-thumbnails',$1),('other',$1)", [path]);
      const trace = { id: first.id, skillMax: 6, lastReturn: "2026-12-26", proofs: [], conflicts: [] };
      const native = await call(db, "tsum_native_apply", [randomUUID(), first.source_url, [{ ...first, trace }]]);
      assert.equal(native.skipped, 1);
      assert.equal((await call(db, "tsum_native_master")).traces[0].last_return, "2026-12-26");
      await call(db, "tsum_native_log", [randomUUID(), { status: "success", observed: 2 }]);
      await assert.rejects(call(db, "tsum_native_status"), denied);
      assert.equal(imported.added, 2);
      assert.equal((await call(db, "tsum_import", [run, first.source_url, [first, pending], false])).id, run);
      assert.equal((await call(db, "tsum_import", [randomUUID(), first.source_url, [first, pending], false])).skipped, 2);
      await assert.rejects(call(db, "tsum_import", [randomUUID(), first.source_url, [first], true]), denied);
      await assert.rejects(db.query("select * from tsum_private.play_logs"), denied);
    });
    await as(db, "authenticated", outsider, async () => {
      await assert.rejects(call(db, "tsum_state"), denied);
      assert.equal(await call(db, "tsum_native_status"), null);
      assert.deepEqual(await call(db, "tsum_image_records"), []);
      assert.equal(await call(db, "tsum_image_object", [first.id]), null);
      const objects = await db.query("select bucket_id from storage.objects");
      assert.deepEqual(objects.rows, [{ bucket_id: "other" }]);
      await assert.rejects(db.query("insert into storage.objects values ('tsum-private-thumbnails','blocked')"), /row-level security/);
      await assert.rejects(call(db, "tsum_import", [randomUUID(), first.source_url, [first], true]), denied);
      assert.deepEqual((await db.query("select * from tsum_private.master")).rows, []);
    });
    const save = cmd => call(db, "tsum_save", [cmd]);
    await as(db, "authenticated", owner, async () => {
      assert.deepEqual((await call(db, "tsum_state")).progress, {});
      assert.equal((await call(db, "tsum_catalog")).rows.length, 2);
      const records = await call(db, "tsum_image_records");
      assert.equal(records[0].status, "stored");
      assert.equal(Object.hasOwn(records[0], "object_path"), false);
      assert.equal(await call(db, "tsum_image_object", [first.id]), "a".repeat(64) + ".webp");
      await assert.rejects(call(db, "tsum_image_write", [[]]), denied);
      assert.deepEqual((await db.query("select bucket_id from storage.objects")).rows, [{ bucket_id: "other" }]);
      const acquisition = await call(db, "tsum_native_status");
      assert.equal(acquisition.latest.status, "success");
      assert.equal(acquisition.traces[0].skill_max, 6);
      await assert.rejects(call(db, "tsum_native_master"), denied);
      const plus = () => command("progress", { tsum_id: first.id, change: { type: "delta", amount: 1 } });
      const a = plus(), b = plus(), c = plus();
      await assert.rejects(save({ ...a, expected_user: second }), /保存先のアカウント/);
      assert.equal((await save({ ...a, expected_user: owner })).progress.example.copies, 1);
      assert.equal((await save(a)).progress.example.copies, 1);
      assert.equal((await save(b)).progress.example.copies, 2);
      assert.equal((await save(c)).progress.example.copies, 3);
      const max = command("progress", { tsum_id: first.id, change: { type: "max" } });
      assert.equal((await save(max)).progress.example.copies, 36);
      const undo = ref => command("progress", { tsum_id: first.id, change: { type: "undo", ref } });
      await assert.rejects(save(undo(c.id)), /取り消せません/);
      assert.equal((await save(undo(max.id))).progress.example.copies, 3);
      await assert.rejects(save(command("progress", { tsum_id: first.id, change: { type: "set", copies: 37 } })), /範囲外/);
      let current = await call(db, "tsum_state");
      current = await save(command("wallet", { value: { ...emptyWallet, coins: 10000 }, revision: current.revision }));
      const play = { id: randomUUID(), tsum_id: first.id, date: "2026-12-27", skill: "SL2 50%", seconds: 120,
        plays: 1, net: 1200, credit: true, base: 1000, after_bonus: 1450, cost: 250 };
      const add = command("play", { value: play, revision: current.revision });
      current = await save(add);
      assert.equal(current.wallet.coins, 11200);
      assert.equal((await save(add)).wallet.coins, 11200);
      await assert.rejects(save(command("play", { value: { ...play, net: 950 }, revision: current.revision })), /check constraint/);
      current = await save(command("play", { value: { ...play, cost: 450, net: 1000 }, revision: current.revision }));
      assert.equal(current.wallet.coins, 11000);
      const plan = { id: randomUUID(), name: "検証用仮計画", kind: "select", currency: "coins", price: 30000, goal: 4,
        target: first.id, begins: "", ends: "", confirmed: false, source: "", tickets: 0, budget: 60000,
        excludes_max: true, model: "equal", members: [{ id: first.id, stock: 1, weight: null }] };
      current = await save(command("plan", { value: plan, revision: current.revision }));
      assert.equal(current.plans[0].id, plan.id);
      const backup = current;
      await assert.rejects(save(command("delete_play", { item: play.id, revision: current.revision - 1 })), /最新/);
      current = await save(command("delete_play", { item: play.id, revision: current.revision }));
      assert.equal(current.wallet.coins, 10000);
      current = await save(command("restore", { value: backup, revision: current.revision }));
      assert.equal(current.wallet.coins, 11000);
      assert.equal(current.plays.length, 1);
      assert.equal(current.progress.example.copies, 3);
      const invalid = { ...backup, progress: { nonexistent: progress(1) } };
      await assert.rejects(save(command("restore", { value: invalid, revision: current.revision })), /範囲外/);
      assert.deepEqual(await call(db, "tsum_state"), current);
    });
    await as(db, "authenticated", second, async () => {
      assert.deepEqual(await call(db, "tsum_image_records"), []);
      assert.equal(await call(db, "tsum_image_object", [first.id]), null);
      assert.deepEqual((await call(db, "tsum_state")).progress, {});
      assert.deepEqual((await call(db, "tsum_state")).plays, []);
      assert.deepEqual((await db.query("select * from tsum_private.operations")).rows, []);
      await assert.rejects(db.query("insert into tsum_private.account(user_id) values ($1)", [owner]), /row-level security/);
    });
    await as(db, "service_role", null, async () => {
      const confirmed = { ...pending, category: "limited", steps: [2], display_rule: "floor" };
      const conflict = { ...first, steps: [4] };
      const duplicate = row("duplicate", first.name);
      const run = await call(db, "tsum_import", [randomUUID(), first.source_url, [confirmed, conflict], false]);
      assert.equal(run.changed, 1);
      assert.equal(run.held, 1);
      assert.equal((await call(db, "tsum_import", [randomUUID(), first.source_url, [duplicate], false])).held, 1);
      const aliasCollision = row("alias-collision", "べつめいテスト", { aliases: [first.name] });
      const aliasNameCollision = row("alias-name-collision", "別名てすと");
      assert.equal((await call(db, "tsum_import", [randomUUID(), first.source_url, [aliasCollision, aliasNameCollision], false])).held, 2);
      const saved = (await call(db, "tsum_native_master")).rows.find(entry => entry.id === first.id);
      const withdrawal = { ...saved, category: "limited", categoryChangeFrom: "permanent",
        trace: { skillMax: 6, proofs: [{ event: "withdrawal", category: "limited", publisher: "tsum-guide-jp",
          url: "https://xn--bdka7fb.jp/998.html" }], conflicts: [] } };
      const rejected = await call(db, "tsum_native_reclassify", [randomUUID(), "invalid evidence", [
        { ...withdrawal, trace: { ...withdrawal.trace, proofs: [] } },
      ]]);
      assert.equal(rejected.held, 1);
      const evidenceRun = randomUUID();
      assert.equal((await call(db, "tsum_native_reclassify", [evidenceRun, "withdrawal", [withdrawal]])).changed, 1);
      assert.equal((await call(db, "tsum_native_reclassify", [evidenceRun, "withdrawal", [withdrawal]])).changed, 1);
      const reclassified = (await call(db, "tsum_native_master")).rows.find(entry => entry.id === first.id);
      assert.equal(reclassified.category, "limited");
      assert.deepEqual(reclassified.steps, first.steps);
      await call(db, "tsum_sync_failure", [randomUUID(), first.source_url, "取得失敗の検証"]);
    });
    await as(db, "authenticated", owner, async () => {
      const current = await call(db, "tsum_state");
      assert.equal(current.progress.example.copies, 3);
      assert.equal(current.progress.pending, undefined);
      const catalog = await call(db, "tsum_catalog");
      const record = catalog.rows.find(entry => entry.id === pending.id);
      assert.equal(record.category, "limited");
      assert.equal(Object.hasOwn(record, "alias_keys"), false);
      assert.equal(catalog.runs[0].status, "failed");
      const revised = { ...record, category: "happiness", expected: record.updated_at };
      assert.equal((await call(db, "tsum_import", [randomUUID(), "review", [revised], true])).changed, 1);
      assert.equal((await call(db, "tsum_import", [randomUUID(), "stale", [revised], true])).held, 1);
    });
  } finally { await db.close(); }
});
