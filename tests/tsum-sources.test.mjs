import assert from "node:assert/strict";
import { test } from "node:test";
import sharp from "sharp";
import { identityKey, parsePage, parseDate, parseFeed } from "../lib/tsum-collection/sources/html.ts";
import { makeFetcher, acquireSource, parseSourcePolicy } from "../lib/tsum-collection/sources/acquire.ts";
import { reconcile, catalogCoverage } from "../lib/tsum-collection/sources/reconcile.ts";
import { runNativeCatalog } from "../lib/tsum-collection/sources/run.ts";
import { imageTermsDigest, syncPrivateImages, thumbnail } from "../lib/tsum-collection/sources/private-images.ts";

const site = { id: "japanese-tsum-index", publisher: "catalog-public", authority: "reference", kind: "index",
  url: "https://catalog.example/list", root: "main", itemPath: "/tsum/", adapter: "jp-catalog", minRows: 2,
  review: { terms: "https://catalog.example/about", basis: "検証用の架空資料", checked: "2026-12-27" } };
const guide = { ...site, id: "skill-guide", publisher: "guide-public", adapter: "skill-guide", url: "https://guide.example/index", itemPath: undefined };
const official = { ...site, id: "line-rss", publisher: "line-disney", authority: "official", adapter: "line-news", kind: "feed",
  root: "body", itemPath: "/archives/", minRows: 1, url: "https://linegame-official.blog.jp/index.rdf" };
const listing = `<main><a class="trow-link" href="/tsum/test/"><span class="trow-name"><span class="trow-no">No.12</span>
  <strong>検証ツム</strong></span><span class="vers"><svg><circle fill="#e4002b"/></svg></span></a>
  <a class="trow-link" href="/tsum/c3po/"><span class="trow-name"><strong>C-3PO</strong></span><span class="vers"><svg><circle fill="#e4002b"/></svg></span></a>
  <a class="trow-link" href="/tsum/foreign/"><span class="trow-name"><strong>海外専用</strong></span><span class="vers"><svg><circle fill="#4a9bef"/></svg></span></a></main>`;
const historic = `<main><table><tr><th>レベル</th><th>必要ツム数</th></tr><tr><td>1→2</td><td>1</td></tr>
  <tr><td>2→3</td><td>2</td></tr><tr><td>3→4</td><td>4</td></tr><tr><td>4→5</td><td>8</td></tr><tr><td>5→6</td><td>さまざま</td></tr></table>
  <table><tr><th>ツム(キャラクター)</th><th>5→6に必要なツム数</th><th>スキルMaxに必要な総ツム数</th></tr>
  <tr><td><a href="/412.html">検証ツム</a></td><td>20</td><td>36</td></tr>
  <tr><td>誤記チェック</td><td>20</td><td>35</td></tr>
  </table></main>`;
const feed = `<?xml version="1.0"?><rss><channel><item><title>ツムツム新ツム告知</title>
  <link>https://linegame-official.blog.jp/archives/1.html</link></item>
  <item><title>別ゲームの告知</title><link>https://linegame-official.blog.jp/archives/2.html</link></item>
  <item><title>ツムツム</title><link>https://other.example/archives/3.html</link></item></channel></rss>`;
const release = `<body><h3>新ツム登場！</h3><div>【登場期間】2026年12月25日(金)11:00</div>
  <b>【新ツム概要】</b><b>検証ツム（曲付き/期間限定）：</b><p>発売のお知らせ</p>
  <h3>復活ツム：「復刻ツム」</h3></body>`;

test("real source structures keep Japanese identities, factual stage counts and explicit debut dates", () => {
  const list = parsePage(listing, new URL(site.url), site).claims;
  assert.deepEqual(list.map(row => row.name), ["検証ツム", "C-3PO"]);
  assert.equal(list[0].collectionOrder, 12);
  const history = parsePage(historic, new URL(guide.url), guide).claims;
  assert.deepEqual(history[0].steps, [1, 2, 4, 8, 20]);
  assert.equal(history[1].steps, null);
  assert.equal(parseDate("2026年12月25日11:00開始"), "2026-12-25");
  assert.equal(parseDate("2026年2月29日"), null);
  const urls = parseFeed(feed, new URL(official.url), official);
  assert.deepEqual(urls, ["https://linegame-official.blog.jp/archives/1.html"]);
  const claims = parsePage(release, new URL(urls[0]), { ...official, kind: "announcements" }).claims;
  assert.equal(claims.find(row => row.name === "検証ツム").date, "2026-12-25");
  assert.equal(claims.find(row => row.name === "復刻ツム").event, "return");
  const built = reconcile([...list, ...history, ...claims], [], [], "bootstrap");
  assert.equal(built.updates.length, 2);
  assert.equal(built.updates[0].category, "limited");
  assert.equal(built.updates[0].trace.skillMax, 6);
  assert.ok(built.discrepancies.some(row => row.name === "復刻ツム"));
  const coverage = catalogCoverage(built.updates, built.updates.map(row => row.trace));
  assert.equal(coverage.corroborated, 1);
  assert.equal(coverage.steps, 1);
  const conflicted = reconcile([...list, ...claims, { ...history[0], steps: [2, 3, 4, 5, 11] },
    { ...history[0], steps: [1, 2, 4, 8, 20] }], built.updates, built.updates.map(row => row.trace), "daily");
  assert.deepEqual(conflicted.updates[0].steps, [1, 2, 4, 8, 20]);
  assert.ok(conflicted.discrepancies.some(row => row.name === "検証ツム"));
});

test("verified growth tables override generic effect levels while conflicts and placeholders remain unresolved", () => {
  const detail = { ...guide, kind: "detail" };
  const page = new URL("https://guide.example/1.html");
  const full = (name, total, values) => `<main><h1 class="entry-title">ツムツム ${name}の評価</h1><table>
    <tr><th colspan="2">スキルMAXまでに必要なツム数 / 合計${total}</th></tr>
    ${values.map((copies, i) => `<tr><td>スキル${i + 1}→${i + 2}</td><td>${copies}</td></tr>`).join("")}
    </table></main>`;
  const verified = parsePage(full("クリスマスプルート", "6", ["2体", "3体"]), page, detail).claims[0];
  const generic = { ...verified, source: site.id, publisher: site.publisher, level: 6, steps: null, skillDetail: undefined };
  const prior = { id: "pluto", name: verified.name, aliases: [], category: "limited", steps: null, release_date: null };
  const exclusion = { ...verified, name: "バレンタイン　ドナルド", authority: "official", event: "debut" };
  const result = reconcile([verified, generic, exclusion], [prior], [{
    id: prior.id, skillMax: 6, proofs: [generic], lastReturn: null, conflicts: [],
  }], "daily");
  assert.deepEqual(result.updates.map(row => [row.id, row.steps, row.trace.skillMax]), [["pluto", [2, 3], 3]]);
  const invalid = parsePage(full("シルバー", "18", [1, 2, 4, 8, 16]), page, detail).claims[0];
  assert.equal(invalid.steps, null);
  const partial = parsePage(full("スポーティーマックス", "", [1, "", "", "", ""]), page, detail).claims[0];
  assert.equal(partial.steps, null);
  assert.equal(partial.level, null);
});

test("a reviewed release-date typo does not conceal a new source conflict", () => {
  const saved = { id: "test-colorful", name: "検証セット", aliases: [], category: "limited", steps: [1, 2],
    release_date: "2024-01-04", collection_order: null };
  const wrong = { name: saved.name, source: "skill-guide", publisher: "guide-public", authority: "reference",
    url: "https://guide.example/161335.html", event: "catalog", date: "2023-01-04", category: "unknown",
    steps: null, level: null, collectionOrder: null, detail: null };
  const accepted = { ...wrong, source: "reviewed-release-date", url: "https://guide.example/161320.html",
    date: saved.release_date, rejectedDebut: { url: wrong.url, date: wrong.date } };
  const traces = [{ id: saved.id, skillMax: 3, lastReturn: null, proofs: [wrong, accepted], conflicts: [] }];
  const repeated = reconcile([wrong], [saved], traces, "daily");
  assert.deepEqual(repeated.discrepancies, []);
  assert.equal(repeated.updates[0].release_date, saved.release_date);
  assert.ok(repeated.updates[0].trace.proofs.some(proof => proof.rejectedDebut?.date === wrong.date));
  const changed = reconcile([{ ...wrong, date: "2024-01-06" }], [saved], traces, "daily");
  assert.equal(changed.updates[0].release_date, saved.release_date);
  assert.match(changed.discrepancies[0].reason, /初登場日/);
});

test("acquisition denies blocked URLs and incomplete indexes, and returns status without dropping data", async () => {
  const log = [];
  const fetcher = makeFetcher(async url => {
    log.push(url.href);
    if (url.pathname === "/robots.txt") {
      return new Response(url.hostname === "guide.example" ? "User-agent: *\nDisallow: /index" : "User-agent: *\nAllow: /");
    }
    if (url.hostname === "catalog.example" && url.pathname === "/list") return new Response(listing);
    if (url.pathname === "/index.rdf") return new Response(feed);
    if (url.pathname === "/archives/1.html") return new Response(release);
    return new Response(null, { status: 404 });
  }, async () => {});
  const options = { limit: 0, knownName: () => false, knownDetail: () => false };
  const blocked = await acquireSource(guide, fetcher, options);
  assert.equal(blocked.result.status, "failed");
  assert.ok(!log.includes(guide.url));
  const undersized = await acquireSource({ ...site, minRows: 3 }, fetcher, options);
  assert.equal(undersized.result.status, "failed");
  assert.deepEqual(undersized.claims, []);
  const { report, entries } = await runNativeCatalog({ mode: "bootstrap", db: null, detailLimit: 1, imageLimit: 0, fetcher,
    policy: JSON.stringify({ sources: [{ ...site, detailLimit: 0 }, guide, official] }) });
  assert.equal(report.status, "partial");
  assert.equal(entries.length, 2);
  assert.equal(report.coverage.dated, 1);
  assert.ok(report.sources.some(result => result.status === "failed"));
  assert.throws(() => parseSourcePolicy(JSON.stringify({ sources: [{ ...site, review: null }] })), /利用条件/);
});

test("ordinary premium residents, discontinued residents and BOX+ are classified separately", () => {
  const premium = { ...guide, adapter: "premium-guide" };
  const roster = `<main><table>
    <tr><td colspan="2">常駐ツム</td></tr><tr><td><a href="/998.html">ジャック</a></td>
    <td><a href="/1.html">通常のツム</a></td></tr>
    <tr><td colspan="2">期間限定のツム</td></tr><tr><td><a href="/2.html">限定のツム</a></td></tr>
    <tr><td colspan="2">プレミアムBOX＋のツム</td></tr><tr><td><a href="/3.html">ツム＋</a></td></tr>
  </table></main>`;
  const claims = parsePage(roster, new URL(premium.url), premium).claims;
  assert.deepEqual(claims.map(row => row.category), ["unknown", "permanent", "limited", "plus"]);
  const retired = `<main><h1 class="entry-title">ツムツム ジャックの評価</h1>
    <p>ジャックはプレミアムBOXから出現する常駐ツムです。しかし、2016年2月以降、出なくなってしまいました。</p>
    <table><tr><td>2017年10月</td><td>ピックアップガチャ ※復活登場</td></tr></table></main>`;
  const details = parsePage(retired, new URL("/998.html", premium.url), { ...premium, kind: "detail" }).claims;
  const original = { id: "jack", name: "ジャック", aliases: [], category: "permanent", steps: [2, 3], release_date: null };
  const result = reconcile([...claims, ...details], [original], [], "daily");
  assert.equal(result.updates.length, 1);
  assert.equal(result.updates[0].category, "limited");
  assert.equal(result.updates[0].categoryChangeFrom, "permanent");
  assert.deepEqual(result.updates[0].steps, original.steps);
  assert.equal(result.updates[0].release_date, null);
  const saved = result.updates[0];
  const outdated = { ...details[0], category: "permanent", source: "historical-skill-counts" };
  const repeated = reconcile([...claims, outdated], [saved], [saved.trace], "daily");
  assert.equal(repeated.updates[0].category, "limited");
  assert.ok(!repeated.discrepancies.some(row => row.reason.includes("分類")));
  assert.equal(identityKey("ライトニング・マックィーン＋(プラス)"), identityKey("ライトニング・マックイーン＋"));
});

test("a generic effect table does not override confirmed growth stages", () => {
  const source = { ...site, kind: "detail" };
  const growth = { id: "happiness", name: "検証ツム", aliases: [], category: "happiness", steps: [2, 4] };
  const fixture = parsePage(listing, new URL(site.url), site).claims[0];
  const built = reconcile([{ ...fixture, source: source.id, level: 6 },
    { ...fixture, source: guide.id, level: 3, steps: [2, 4] }], [growth], [], "daily");
  assert.deepEqual(built.updates[0].steps, [2, 4]);
  assert.equal(built.updates[0].trace.skillMax, 3);
  assert.deepEqual(built.discrepancies, []);
});

test("licensed-image processing produces bounded content-addressable WebP input", async () => {
  const png = await sharp({ create: { width: 320, height: 240, channels: 4, background: "#aaddaa" } }).png().toBuffer();
  const webp = await thumbnail(png);
  const image = await sharp(webp).metadata();
  assert.equal(image.format, "webp");
  assert.equal(image.width, 160);
  assert.equal(image.height, 120);
});

test("private image sync prioritizes new entries, reports missing thumbnails, and avoids re-fetching stored images", async () => {
  const color = await sharp({ create: { width: 64, height: 64, channels: 4, background: "#aaddaa" } }).png().toBuffer();
  const terms = "<main>本人用の画像保存を確認した資料</main>";
  const settings = {
    scope: "owner-private", url: "https://www.tsumtsum.app/tsum/", terms: "https://www.tsumtsum.app/about/",
    checked: "2026-12-28", termsTextSha256: imageTermsDigest(terms), basis: "利用条件を確認した検証用資料", aliases: [],
  };
  const row = (name, slug, order, img) => `<a class="trow-link" href="/tsum/${slug}/">
    <span class="trow-name"><span class="trow-no">No.${order}</span><strong>${name}</strong></span>
    <span class="vers"><svg><circle fill="#e4002b"/></svg></span>${img ? `<img src="${img}">` : ""}</a>`;
  const index = `<main>
    ${row("先行ツム", "old", 1, "/media/old/thumb.webp")}
    ${row("新顔ツム", "new", 2, "/media/new/thumb.webp")}
    ${row("画像なし", "absent", 3, "/media/other/thumb.webp")}
    ${Array.from({ length: 700 }, (_, i) => row(`検証用${i}`, `fixture${i}`, i + 4, "")).join("")}
  </main>`;
  const checked = [];
  const uploaded = [];
  const records = new Map();
  const db = {
    async rpc(name, args) {
      if (name === "tsum_image_records") return { data: [...records.values()] };
      assert.equal(name, "tsum_image_write");
      for (const item of args.entries) records.set(item.id, { ...item, checked_at: new Date().toISOString() });
      return { data: args.entries.length };
    },
    storage: { from(bucket) {
      assert.equal(bucket, "tsum-private-thumbnails");
      return { async upload(path, body, options) { uploaded.push({ path, length: body.length, options }); return {}; } };
    } },
  };
  const fetcher = {
    async page(url) { return url.href === settings.terms ? terms : index; },
    async image(url) { checked.push(url.pathname); return color; },
  };
  const catalog = [
    { id: "old", name: "先行ツム", collection_order: 1 }, { id: "new", name: "新顔ツム", collection_order: 2 },
    { id: "absent", name: "画像なし", collection_order: 3 },
  ];
  const policy = { sources: [], images: [], imageCatalog: settings };
  const first = await syncPrivateImages(db, catalog, new Set(["new"]), policy, 1, fetcher);
  assert.deepEqual(checked, ["/media/new/thumb.webp"]);
  assert.equal(first.stored, 1);
  assert.equal(records.get("absent").status, "unavailable");
  assert.equal(uploaded[0].options.cacheControl, "0");
  assert.match(uploaded[0].path, /^[0-9a-f]{64}\.webp$/);
  await syncPrivateImages(db, catalog, new Set(), policy, 2, fetcher);
  assert.deepEqual(checked, ["/media/new/thumb.webp", "/media/old/thumb.webp"]);
  assert.equal(records.get("old").status, "stored");
  await syncPrivateImages(db, catalog, new Set(), policy, 2, fetcher);
  assert.equal(checked.length, 2);
});
