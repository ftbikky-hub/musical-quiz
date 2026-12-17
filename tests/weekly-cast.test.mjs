import { test } from "node:test";
import vm from "node:vm";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { PGlite } from "@electric-sql/pglite";
import {
  normalizeSheet,
  castForDate,
  parseSlots,
  changeLabels,
  mondayOf,
  shift,
  tokyoDay,
} from "../lib/weekly-cast/model.ts";
import {
  discover,
  parseCastPage,
  officialReader,
} from "../lib/weekly-cast/source.ts";
import { runCast, validatePublishedPeriod } from "../lib/weekly-cast/run.ts";
import { dueCastScope, scheduleWindow } from "../lib/weekly-cast/schedule.ts";
import { parseCapturedCastPage } from "../lib/weekly-cast/capture.ts";

const starts = "2026-12-07",
  ends = "2026-12-13";
const target = {
  kind: "weekly",
  url: "https://www.shiki.jp/cast/weekly/1234_5678",
};
const sheet = {
  ...target,
  work: "検証用作品",
  performance: "テスト公演",
  city: "東京",
  theater: "試験劇場",
  starts,
  ends,
  periodRaw: "2026年12月7日〜12月13日",
  updatedRaw: "12月10日",
  entries: [
    {
      category: "主要キャスト",
      role: "役一",
      actor: "甲",
      raw: "7日(月)昼、9日夜",
    },
    { category: "男性アンサンブル", role: "1枠", actor: "乙", raw: "" },
    { category: "女性アンサンブル", role: "", actor: "丙", raw: "" },
    { category: "クワイヤ", role: "", actor: "丁", raw: "配役未定" },
    { category: "特別出演", role: "", actor: "戊", raw: "10日" },
  ],
};
const previousTarget = {
  kind: "actual",
  url: "https://www.shiki.jp/cast/previous",
};
const nextTarget = {
  kind: "weekly",
  url: "https://www.shiki.jp/cast/weekly/2345_all",
};
const listPage = (targets = [target]) => `<div id="mainArea">
  <h1 class="mainTitle">週間予定キャスト</h1>
  <div id="leftcontents"><div class="productionList"><ul>
    ${targets.map(({ url }) => `<li><a href="${url}">見本公演</a></li>`).join("")}
  </ul></div><ul id="backLink"><li><a href="/cast/previous">前日キャストはこちら</a></li></ul></div>
</div>`;
const box = (
  bill,
  second,
) => `<div class="generalFormTable"><table><tr><td colspan="2">
  <table class="inTable"><tr><td class="top">役一</td><td>${bill}</td><tr>${second ?? ""}</table></td></tr>
  <tr><td><br>【男性アンサンブル】<br>乙<br></td><td><br>【女性アンサンブル】<br>丙<br></td></tr>
  <tr><td>【クワイヤ】<br>丁<br></td><td>【特別出演】<br>戊<br></td></tr>
</table></div>`;
const markup = `<div id="mainArea"><h1 class="mainTitle">週間予定キャスト</h1><div id="leftcontents">
  <h2><span>『検証用作品　東京』　（試験劇場（地区））</span></h2>
  <div class="titleBox020"><div class="articletit">今週のキャスト情報</div><span class="date">（2026/12/09 更新）</span></div>
  ${box("甲　（7日（月）昼，9日（夜））<br>己（10日～13日）<br>")}
</div></div>`;
const multipleTableMarkup = markup.replace(
  "</table></div>",
  '<tr><td colspan="2"><table class="inTable"><tr><td class="top">子役</td><td>己</td></tr></table></td></tr></table></div>',
);
const previousMarkup = `<div id="mainArea"><h1 class="mainTitle">前日キャスト</h1>
  <div class="titleBox"><h2 class="articletit">2026年12月09日の出演者</h2><span class="date">2026-12-10</span></div>
  <div class="opusLink"><a name="top"></a><a href="#1234_1111_00">検証用作品</a><a href="#2345_1111_00">作品二</a></div>
  <a name="1234_1111_00"></a><h3><span>『検証用作品　東京』　（試験劇場（地区））</span></h3>
  ${box("甲", '<tr><td class="top"></td><td>庚</td><tr>')}
  <a name="2345_1111_00"></a><h3><span>『作品二　全国』</span></h3>
  ${box("己")}
</div>`;

test("official-shaped list discovers weekly shows and the single previous-day page", () => {
  assert.deepEqual(discover(listPage([target, nextTarget])), [
    target,
    nextTarget,
    previousTarget,
  ]);
  assert.throws(() => discover("<main>お知らせ</main>"));
  assert.throws(() => discover(listPage([target, target])), /重複/);
  assert.throws(
    () =>
      discover(
        listPage([{ url: "https://example.org/cast/weekly/1234_5678" }]),
      ),
    /劇団四季/,
  );
});

test("Monday uses official dates and rejects future or out-of-window listings", () => {
  const monday = "2026-12-14";
  const [weekly] = parseCastPage(markup, target);
  const [actual] = parseCastPage(previousMarkup, previousTarget);
  assert.doesNotThrow(() => validatePublishedPeriod(weekly, monday));
  assert.doesNotThrow(() => validatePublishedPeriod({ ...weekly, starts: monday }, monday));
  assert.doesNotThrow(() => validatePublishedPeriod(actual, monday));
  assert.throws(() => validatePublishedPeriod({ ...weekly, starts: "2026-11-30" }, monday), /2026-11-30/);
  assert.throws(() => validatePublishedPeriod({ ...actual, starts: monday }, monday), /2026-12-14/);
});

test("official weekly role marked 未定 is kept without inventing a performer", () => {
  const [weekly] = parseCastPage(markup.replace(
    "甲　（7日（月）昼，9日（夜））<br>己（10日～13日）",
    "未定",
  ), target);
  const [pending] = weekly.entries;
  assert.deepEqual(pending, {
    category: "主要キャスト", role: "役一", actor: "", raw: "未定", slots: [],
  });
  assert.ok(weekly.entries.some((e) => e.actor === "乙"));
  assert.equal(changeLabels([pending], [{ ...pending, actor: "甲", raw: "" }]), "配役確定");
  assert.throws(() => parseCastPage(previousMarkup.replace(">甲</td>", ">未定</td>"), previousTarget));
  assert.throws(() => normalizeSheet({ ...weekly, entries: [{ ...pending, role: "" }] }));
});

test("backup slots follow the actual start in JST and catch a missed noon job", async () => {
  const at = time => new Date("2026-12-14T"+time+":00Z");
  const db = castReliabilityDb();
  assert.equal(scheduleWindow(at("00:57")).weeklyStart.toISOString(),"2026-12-13T23:00:00.000Z");
  assert.equal(await dueCastScope(db,at("02:57")),"weekly");
  assert.equal(await dueCastScope(db,at("03:17")),"both");
  db.rows.push(castRun("weekly","03:19",{alert_scope:"weekly"}));
  assert.equal(await dueCastScope(db,at("03:47")),"actual");
  db.rows.push(castRun("actual","03:48",{alert_scope:"actual"}));
  db.observations.push(castCoverage("actual","2026-12-13"));
  assert.equal(await dueCastScope(db,at("04:10")),null);
  assert.equal(await dueCastScope(db,at("05:17")),"weekly");
  assert.equal(await dueCastScope(castReliabilityDb(),at("05:17")),"both");
});

test("isolated upstream error preserves other shows and logs partial failure", async (t) => {
  const saved = [], errors = [], requests = [], updates = [];
  const previous = process.env.SHIKI_CAST_SOURCE_REVIEWED;
  process.env.SHIKI_CAST_SOURCE_REVIEWED = "true";
  t.after(() => {
    if (previous === undefined) delete process.env.SHIKI_CAST_SOURCE_REVIEWED;
    else process.env.SHIKI_CAST_SOURCE_REVIEWED = previous;
  });
  t.mock.timers.enable({ apis: ["Date", "setTimeout"], now: new Date("2026-12-13T17:00:00Z") });
  let status = 502;
  t.mock.method(globalThis, "fetch", async (url) => {
    requests.push(url);
    if (url.endsWith("robots.txt")) return new Response("User-agent: *\nAllow: /");
    if (url === "https://www.shiki.jp/cast/") return new Response(listPage([target, nextTarget]));
    if (url === target.url) return new Response(null, { status });
    return new Response(markup);
  });
  const db = {
    rpc: async (name, args) => {
      if (name === "wc_record") saved.push(args.p);
      return { data: "run" };
    },
    from: () => ({
      update: (update) => {
        updates.push(update);
        return { eq: () => ({ is: async () => ({}) }) };
      },
      insert: async (error) => { errors.push(error); return {}; },
    }),
  };
  async function acquire() {
    const rejection = assert.rejects(runCast(db, "scheduled", undefined, "weekly"), /一部の公演/);
    for (let i = 0; i < 20; i++) {
      await new Promise(setImmediate);
      t.mock.timers.tick(2000);
    }
    await rejection;
  }
  await acquire();
  assert.equal(errors[0].error, "公式サイト HTTP 502");
  assert.equal(saved.length, 1);
  assert.equal(saved[0].starts, starts);
  assert.ok(updates.at(-1).error);
  status = 429;
  requests.length = 0;
  await acquire();
  assert.equal(errors.at(-1).error, "公式サイト HTTP 429");
  assert.ok(!requests.includes(nextTarget.url));
  assert.ok(updates.some(update => update.enabled === false));
  assert.equal(saved.length, 1);
});
test("official-shaped details preserve nested theater labels, named cast, original dates and grouping", () => {
  const [weekly] = parseCastPage(markup, target);
  assert.equal(weekly.entries.length, 6);
  assert.equal(weekly.starts, starts);
  assert.equal(weekly.ends, ends);
  assert.equal(weekly.city, "東京");
  assert.equal(weekly.theater, "試験劇場（地区）");
  assert.equal(
    weekly.entries.find((e) => e.actor === "甲").raw,
    "（7日（月）昼，9日（夜））",
  );
  assert.deepEqual(weekly.entries.find((e) => e.actor === "甲").slots, [
    { date: "2026-12-07", session: "昼" },
    { date: "2026-12-09", session: "夜" },
  ]);
  assert.deepEqual(
    weekly.entries.find((e) => e.actor === "己").slots.map((slot) => slot.date),
    ["2026-12-10", "2026-12-11", "2026-12-12", "2026-12-13"],
  );
  const continuationMarkup = markup.replace(
    '<table class="inTable"><tr><td class="top">役一</td><td>甲　（7日（月）昼，9日（夜））<br>己（10日～13日）<br></td></tr>',
    '<table class="inTable"><tr><td class="top">役一</td><td>甲</td></tr><tr><td class="top"></td><td>己</td></tr>',
  );
  const [continuation] = parseCastPage(continuationMarkup, target);
  assert.equal(continuation.entries.find((e) => e.actor === "己").role, "役一");
  const [multipleTable] = parseCastPage(multipleTableMarkup, target);
  assert.equal(
    multipleTable.entries.find((e) => e.role === "子役").actor,
    "己",
  );
  const actual = parseCastPage(previousMarkup, previousTarget);
  assert.deepEqual(
    actual.map((s) => s.work),
    ["検証用作品", "作品二"],
  );
  assert.equal(actual[1].theater, "");
  assert.equal(actual[0].entries.find((e) => e.actor === "庚").role, "役一");
  assert.deepEqual(actual[0].entries.find((e) => e.actor === "乙").slots, [
    { date: "2026-12-09", session: null },
  ]);
  for (const bad of [
    markup.replace('class="inTable"', 'class="unknown"'),
    markup.replace("（2026/12/09 更新）", "更新日不明"),
    markup.replace("【クワイヤ】", "クワイヤ"),
    markup.replace("役一</td><td>", "役一</td><td></td><td>"),
    markup.replace("</table></div>", "</table><table></table></div>"),
  ])
    assert.throws(() => parseCastPage(bad, target));
  assert.throws(
    () =>
      parseCastPage(
        previousMarkup.replace("#2345_1111_00", "#9999_1111_00"),
        previousTarget,
      ),
    /目次/,
  );
});
test("dates: do not infer unspecified dates or sessions, unknown tokens, contradictory weekdays or mixed raw text", () => {
  assert.deepEqual(parseSlots("７日（月）昼、9日夜、10日", starts, ends), [
    { date: starts, session: "昼" },
    { date: "2026-12-09", session: "夜" },
    { date: "2026-12-10", session: null },
  ]);
  for (const raw of [
    "",
    "未定",
    "7日夜、未定",
    "15日",
    "7日(火)",
    "7日(昼",
    "9日～7日",
    "9日（昼）～11日",
    "2025年12月7日",
    "12月7日以降",
  ])
    assert.deepEqual(parseSlots(raw, starts, ends), []);
  assert.deepEqual(parseSlots("1月1日夜", "2026-12-28", "2027-01-03"), [
    { date: "2027-01-01", session: "夜" },
  ]);
  assert.equal(mondayOf(tokyoDay(new Date("2026-12-06T16:00:00Z"))), starts);
  assert.equal(
    normalizeSheet(sheet).entries.find((x) => x.actor === "丁").raw,
    "配役未定",
  );
  const ordered = normalizeSheet({ ...sheet, entries: [...sheet.entries].reverse() });
  assert.deepEqual(
    ordered.entries.map((entry) => entry.actor),
    [...sheet.entries].reverse().map((entry) => entry.actor),
  );
  assert.throws(() =>
    normalizeSheet({
      ...sheet,
      url: "https://www.shiki.jp.example.test/cast/",
    }),
  );
  assert.throws(() => normalizeSheet({ ...sheet, entries: [] }));
});
test("changes retain replacement, addition, removal and date/session labels", () => {
  const a = normalizeSheet(sheet).entries.find((x) => x.actor === "甲");
  assert.equal(changeLabels([a], [{ ...a, actor: "新人" }]), "キャスト交代");
  assert.equal(changeLabels([a], []), "キャスト削除");
  assert.equal(changeLabels([], [a]), "キャスト追加");
  assert.match(
    changeLabels(
      [a],
      [{ ...a, slots: [{ date: "2026-12-08", session: "夜" }] }],
    ),
    /出演日変更.*時間帯変更/,
  );
  assert.equal(
    changeLabels(
      [a],
      [{ ...a, slots: a.slots.map((s) => ({ ...s, session: "昼" })) }],
    ),
    "時間帯変更",
  );
});
test("closed source gate prevents network access and records failed manual import", async () => {
  const prev = process.env.SHIKI_CAST_SOURCE_REVIEWED;
  try {
    delete process.env.SHIKI_CAST_SOURCE_REVIEWED;
    await assert.rejects(officialReader(), /未確認/);
  } finally {
    if (prev) process.env.SHIKI_CAST_SOURCE_REVIEWED = prev;
  }
  const updates = [];
  const db = {
    rpc: async (name) => {
      assert.equal(name, "wc_begin");
      return { data: "test" };
    },
    from: () => ({
      update: (v) => {
        updates.push(v);
        return { eq: () => ({ is: async () => ({}) }) };
      },
    }),
  };
  await assert.rejects(runCast(db, "import", "{"), /JSON/);
  assert.equal(updates[0].target_count, 1);
  assert.match(updates.at(-1).error, /JSON/);
});
const migration = await readFile(
  new URL(
    "../supabase/migrations/20261210025337_weekly_cast.sql",
    import.meta.url,
  ),
  "utf8",
);
const favoriteMigration = await readFile(
  new URL(
    "../supabase/migrations/20261210040000_weekly_cast_favorites.sql",
    import.meta.url,
  ),
  "utf8",
);
const repairMigration = await readFile(
  new URL(
    "../supabase/migrations/20261210110000_weekly_cast_repair.sql",
    import.meta.url,
  ),
  "utf8",
);
const orderMigration = await readFile(
  new URL(
    "../supabase/migrations/20261210112000_weekly_cast_order_insensitive.sql",
    import.meta.url,
  ),
  "utf8",
);
const alertsMigration = await readFile(
  new URL("../supabase/migrations/20261210140800_weekly_cast_alerts.sql", import.meta.url),
  "utf8",
);
for (const oldDefaults of [false, true]) test(`cast alert permissions, complete runs, Monday rollover, favorites and push dedup (${oldDefaults})`, async () => {
  const db = new PGlite();
  try {
    await db.exec("create role anon; create role authenticated; create role service_role bypassrls; grant usage on schema public to anon, authenticated, service_role");
    if (oldDefaults) await db.exec("alter default privileges in schema public grant all on tables to anon,authenticated,service_role");
    for (const sql of [migration, favoriteMigration, repairMigration, orderMigration, alertsMigration]) await db.exec(sql);
    for (const role of ["anon", "authenticated"]) {
      await db.exec("set role " + role);
      for (const table of ["wc_alerts", "wc_alert_baselines", "wc_push_config", "wc_push_subscriptions", "wc_push_deliveries"])
        await assert.rejects(db.query("select * from " + table), /permission denied/);
      await assert.rejects(db.query("select * from wc_claim_push()"), /permission denied/);
      await db.exec("reset role");
    }
    await db.exec("set role service_role");
    const scalar = async (sql, args = []) => Object.values((await db.query(sql, args)).rows[0])[0];
    const count = (table) => scalar("select count(*)::int from " + table);
    const a = (actor, role = "一", raw = "") => ({ category: "主要キャスト", actor, role, raw });
    const show = (work, entries, day, kind = "weekly") => normalizeSheet({
      ...sheet, work, performance: work, entries, kind,
      starts: day, ends: kind === "weekly" ? (day === starts ? ends : "2026-12-20") : day,
    });
    async function run(sheets, { scope = "weekly", error = null, target = sheets.length } = {}) {
      const id = await scalar("select wc_begin('import')");
      await db.query("update wc_runs set mode='manual',target_count=$2,alert_scope=$3 where id=$1", [id,target,scope]);
      for (const s of sheets) await db.query("select wc_record($1,$2)", [id,JSON.stringify(s)]);
      await db.query("update wc_runs set finished_at=now(),error=$2 where id=$1", [id,error]);
      return id;
    }
    await db.exec(`insert into wc_favorites(actor) values ('甲');
      insert into wc_push_subscriptions(endpoint,keys,audience) values
        ('all','{}','all'),('favorite','{}','favorites');`);
    const initial = [show("作品A",[a("甲","一","7日"),a("乙","二")],starts),show("作品B",[a("丙")],starts)];
    await run(initial);
    assert.equal(await count("wc_alerts"), 0);

    const monday = "2026-12-14";
    const next = [show("作品A",[a("乙","二"),a("甲","一","14日")],monday),show("作品B",[a("丙")],monday)];
    await run([next[0], initial[1]]);
    assert.equal(await scalar("select starts::text from wc_alert_baselines where kind='weekly'"), starts);
    assert.equal(await count("wc_alerts"), 0);
    await run(next);
    assert.equal(await count("wc_alerts"), 0);
    const moved = [show("作品A",[a("丁"),a("乙","二")],monday),show("作品B",[a("甲"),a("戊","二")],monday)];
    await run([moved[0]], { error: "解析エラー", target: 2 });
    await run([moved[0]], { target: 2 });
    assert.equal(await count("wc_alerts"), 0);
    const runId = await run(moved);
    assert.equal(await count("wc_alerts"), 2);
    assert.equal(await scalar("select jsonb_array_length(changes) from wc_alerts where work='作品B'"), 2);
    assert.equal(await scalar("select moves->0->>'actor' from wc_alerts where work='作品B'"), "甲");
    assert.deepEqual(await scalar("select favorites from wc_alerts where work='作品A'"), ["甲"]);
    assert.equal(await count("wc_notifications"), 0);
    await run(moved);
    await db.query("update wc_runs set finished_at=now() where id=$1", [runId]);
    assert.equal(await count("wc_alerts"), 2);

    // A different actor's added role is not a favorite change.
    const different = [moved[0],show("作品B",[a("甲"),a("戊","二"),a("己","三")],monday)];
    await run(different);
    assert.equal(await count("wc_alerts"), 3);
    assert.equal(await count("wc_push_deliveries"), 5);
    for (let i=0;i<5;i++) assert.ok(await scalar("select alert_id from wc_claim_push()"));
    assert.equal(await count("wc_claim_push()"), 0);
    await db.exec("update wc_alerts set read_at=now()");
    await assert.rejects(db.exec("update wc_alerts set work='改変'"), /permission denied/);

    const actual = (actor, day) => [show("作品B",[a(actor)],day,"actual")];
    await run(actual("甲","2026-12-14"), { scope: "actual" });
    await run(actual("戊","2026-12-15"), { scope: "actual" });
    assert.equal(await count("wc_alerts"), 3);
    await run(actual("乙","2026-12-15"), { scope: "actual" });
    assert.equal(await scalar("select count(*)::int from wc_alerts where kind='actual'"), 1);
  } finally {
    await db.close();
  }
});
for (const oldDefaults of [false, true])
  test(
    "transactional snapshots, history, permissions, filters and independent periods with old grants " +
      oldDefaults,
    async () => {
      const db = new PGlite();
      try {
        await db.exec(
          "create role anon; create role authenticated; create role service_role bypassrls; grant usage on schema public to anon, authenticated, service_role",
        );
        if (oldDefaults)
          await db.exec(
            "alter default privileges in schema public grant all on tables to anon,authenticated,service_role",
          );
        await db.exec(migration);
        await db.exec(favoriteMigration);
        await db.exec(repairMigration);
        await db.exec(orderMigration);
        const access = {
          wc_runs: ["SELECT", "INSERT", "UPDATE"],
          wc_settings: ["SELECT", "UPDATE"],
          wc_productions: ["SELECT", "INSERT"],
          wc_periods: ["SELECT", "INSERT"],
          wc_versions: ["SELECT", "INSERT", "UPDATE"],
          wc_changes: ["SELECT", "INSERT"],
          wc_observations: ["SELECT", "INSERT"],
          wc_favorites: ["SELECT", "INSERT", "DELETE"],
          wc_notifications: ["SELECT", "INSERT", "UPDATE"],
        };
        for (const role of ["anon", "authenticated", "service_role"]) {
          for (const [table, ops] of Object.entries(access)) {
            const {
              rows: [row],
            } = await db.query(
              "select relrowsecurity, array(select op from unnest(array['SELECT','INSERT','UPDATE','DELETE','TRUNCATE','REFERENCES','TRIGGER']) op where has_table_privilege($1,$2,op)) allowed from pg_class where oid=to_regclass($2)",
              [role, table],
            );
            assert.equal(row.relrowsecurity, true);
            assert.deepEqual(row.allowed, role === "service_role" ? ops : []);
          }
          if (role !== "service_role") {
            await db.exec("set role " + role);
            for (const sql of [
              "select * from wc_search",
              "select * from wc_current",
              "select * from wc_history",
              "select * from wc_run_summary",
              "select wc_begin('manual')",
              "select wc_record(gen_random_uuid(),'{}')",
              "select * from wc_suggest('actor','甲')",
            ])
              await assert.rejects(db.query(sql), /permission denied/);
            await db.exec("reset role");
          }
        }
        await db.exec("set role service_role");
        const scalar = async (sql, args = []) =>
          Object.values((await db.query(sql, args)).rows[0])[0];
        const finish = (id) =>
          db.query(
            "update wc_runs set finished_at=now(),target_count=1 where id=$1",
            [id],
          );
        const scheduled = await scalar("select wc_begin('scheduled')");
        assert.ok(scheduled);
        await finish(scheduled);
        const begin = () => scalar("select wc_begin('import')");
        const write = (id, s) =>
          db.query("select wc_record($1,$2)", [id, JSON.stringify(s)]);
        async function record(s) {
          const id = await begin();
          await write(id, normalizeSheet(s));
          await finish(id);
        }
        await db.exec("insert into wc_favorites(actor) values ('甲')");
        const id = await begin();
        await assert.rejects(begin(), /実行中/);
        await write(id, normalizeSheet(sheet));
        await assert.rejects(write(id, normalizeSheet(sheet)), /duplicate key/);
        await finish(id);
        await assert.rejects(write(id, normalizeSheet(sheet)), /終了/);
        await record({
          ...sheet,
          entries: [...sheet.entries].reverse(),
          updatedRaw: "12月11日",
        });
        assert.equal(await scalar("select count(*)::int from wc_versions"), 1);
        assert.equal(
          await scalar("select count(*)::int from wc_observations"),
          2,
        );
        const changed = {
          ...sheet,
          entries: sheet.entries.map((e, i) =>
            i ? e : { ...e, actor: "交代俳優" },
          ),
        };
        await record(changed);
        assert.equal(await scalar("select count(*)::int from wc_changes"), 1);
        assert.equal(
          await scalar("select before_cast->0->>'actor' from wc_history"),
          "甲",
        );
        assert.equal(
          await scalar("select after_cast->0->>'actor' from wc_history"),
          "交代俳優",
        );
        const bad = await begin();
        await assert.rejects(
          write(bad, { ...normalizeSheet(sheet), entries: [] }),
          /空の配役/,
        );
        await finish(bad);
        assert.equal(await scalar("select revision from wc_current"), 2);
        const futureWeek = shift(mondayOf(tokyoDay() > ends ? tokyoDay() : ends), 7);
        await record({
          ...sheet,
          starts: futureWeek,
          ends: shift(futureWeek, 6),
          periodRaw: futureWeek,
        });
        await record({
          ...sheet,
          kind: "actual",
          starts: "2026-12-09",
          ends: "2026-12-09",
          periodRaw: "12月9日",
        });
        assert.equal(await scalar("select count(*)::int from wc_current"), 3);
        await record({
          ...sheet,
          work: "移動後作品",
          performance: "移動後公演",
          starts: futureWeek,
          ends: shift(futureWeek, 6),
          periodRaw: futureWeek,
        });
        assert.equal(
          await scalar("select count(*)::int from wc_notifications where kind='work_move' and actor='甲'"),
          1,
        );
        assert.equal(
          await scalar(
            "select count(*)::int from wc_search where actor like '%代%' and work like '%検証%' and role like '%一%' and city='東京' and category='主要キャスト' and filter_start<='2026-12-09' and filter_end>='2026-12-09'",
          ),
          1,
        );
        assert.equal(
          await scalar("select label from wc_suggest('actor','交代')"),
          "交代俳優",
        );
        await record(sheet);
        assert.equal(
          await scalar(
            "select revision from wc_current where kind='weekly' and starts='2026-12-07'",
          ),
          3,
        );
      } finally {
        await db.close();
      }
    },
  );

test("HTTP diagnostics stay gated and stop at robots denial or redirect", async (t) => {
  const { probeCastHttp } = await import("../lib/weekly-cast/probe.ts");
  const calls = [];
  let response;
  t.mock.method(globalThis, "fetch", async (url, options) => {
    calls.push(url);
    assert.equal(options.redirect, "manual");
    assert.equal(options.headers["User-Agent"], "TheatreNotesCast/1.0");
    return response;
  });
  const previous = process.env.SHIKI_CAST_PROBE_APPROVED;
  try {
    delete process.env.SHIKI_CAST_PROBE_APPROVED;
    await assert.rejects(probeCastHttp(target.url), /利用条件/);
    assert.equal(calls.length, 0);
    process.env.SHIKI_CAST_PROBE_APPROVED = "true";
    await assert.rejects(probeCastHttp("https://example.org/cast/other"));
    for (const status of [302, 403, 429]) {
      response = new Response("blocked", {
        status,
        headers: { "Content-Type": "text/plain" },
      });
      const result = await probeCastHttp(target.url);
      assert.equal(result.ok, false);
      assert.deepEqual(result.replies, [
        { stage: "robots", status, contentType: "text/plain" },
      ]);
    }
    response = new Response("<html>応答エラー</html>", {
      headers: { "Content-Type": "text/html" },
    });
    const wrongType = await probeCastHttp(target.url);
    assert.equal(wrongType.stage, "robots");
    assert.match(wrongType.message, /Content-Type/);
    response = new Response("User-agent: TheatreNotesCast\nDisallow: /cast/\n");
    const denied = await probeCastHttp(target.url);
    assert.equal(denied.stage, "index");
    assert.match(denied.message, /robots.txt/);
    assert.deepEqual(calls, Array(5).fill("https://www.shiki.jp/robots.txt"));
  } finally {
    if (previous === undefined) delete process.env.SHIKI_CAST_PROBE_APPROVED;
    else process.env.SHIKI_CAST_PROBE_APPROVED = previous;
  }
});

const savedSource = (url, html) => {
  const escaped = html
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;");
  return `<!-- saved from url=(${url.length})${url} --><div class="line-gutter-backdrop"></div><div class="source-container"><table><tr><td class="line-content">${escaped}</td></tr></table></div>`;
};

test("saved cast uploads accept Chrome source or a supplied URL and validate the whole page before saving", async () => {
  assert.equal(
    parseCapturedCastPage(savedSource(target.url, markup))[0].url,
    target.url,
  );
  assert.equal(parseCapturedCastPage(markup, target.url).length, 1);
  assert.equal(
    parseCapturedCastPage(savedSource(previousTarget.url, previousMarkup))
      .length,
    2,
  );
  assert.throws(() => parseCapturedCastPage(markup), /URL を入力/);
  assert.throws(
    () =>
      parseCapturedCastPage(savedSource(target.url, markup), nextTarget.url),
    /一致しません/,
  );
  assert.throws(
    () => parseCapturedCastPage(listPage(), "https://www.shiki.jp/cast/"),
    /詳細/,
  );
  assert.throws(
    () =>
      parseCapturedCastPage(
        markup,
        "https://example.org/cast/weekly/1234_5678",
      ),
    /劇団四季/,
  );

  const calls = [];
  const db = {
    rpc: async (name, args) => {
      calls.push([name, args]);
      return name === "wc_begin" ? { data: "test-run" } : {};
    },
    from: () => ({
      update: (values) => {
        calls.push(["update", values]);
        return { eq: () => ({ is: async () => ({}) }) };
      },
    }),
  };
  const malformatted = previousMarkup.replace(
    "【クワイヤ】<br>丁",
    "区分不明<br>丁",
  );
  await assert.rejects(
    runCast(db, "import", { html: malformatted, url: previousTarget.url }),
    /出演者区分/,
  );
  assert(!calls.some(([name]) => name === "wc_record"));
  calls.length = 0;
  await runCast(db, "import", {
    html: savedSource(previousTarget.url, previousMarkup),
  });
  assert(
    calls.some(
      ([name, values]) => name === "update" && values.target_count === 2,
    ),
  );
  assert.deepEqual(
    calls
      .filter(([name]) => name === "wc_record")
      .map(([, args]) => args.p.work),
    ["検証用作品", "作品二"],
  );
});

test("offline captured HTML command checks coverage and compares independent expectations", async () => {
  const { mkdtemp, rm, writeFile } = await import("node:fs/promises");
  const { tmpdir } = await import("node:os");
  const { join } = await import("node:path");
  const { spawnSync } = await import("node:child_process");
  const dir = await mkdtemp(join(tmpdir(), "cast-html-"));
  try {
    const date = "2026-12-09";
    const files = {
      "index.html": savedSource("https://www.shiki.jp/cast/", listPage()),
      "weekly.html": markup,
      "actual.html": previousMarkup,
    };
    await Promise.all(
      Object.entries(files).map(([name, content]) =>
        writeFile(join(dir, name), content),
      ),
    );
    const categoryCounts = {
      主要キャスト: 2,
      男性アンサンブル: 1,
      女性アンサンブル: 1,
      クワイヤ: 1,
      特別出演: 1,
    };
    const weekly = {
      ...target,
      file: "weekly.html",
      starts,
      ends,
      work: "検証用作品",
      categoryCounts,
      samples: [
        {
          category: "主要キャスト",
          role: "役一",
          actor: "甲",
          raw: "（7日（月）昼，9日（夜））",
          slots: [
            { date: starts, session: "昼" },
            { date, session: "夜" },
          ],
        },
      ],
    };
    const actual = {
      ...weekly,
      file: "actual.html",
      url: previousTarget.url,
      kind: "actual",
      starts: date,
      ends: date,
      samples: [
        {
          category: "男性アンサンブル",
          role: "",
          actor: "乙",
          raw: "",
          slots: [{ date, session: null }],
        },
      ],
    };
    const secondActual = {
      ...actual,
      work: "作品二",
      categoryCounts: { ...categoryCounts, 主要キャスト: 1 },
    };
    const manifest = join(dir, "manifest.json");
    const run = async (details, weeklyCount = 1) => {
      await writeFile(
        manifest,
        JSON.stringify({ index: "index.html", weeklyCount, details }),
      );
      return spawnSync(
        process.execPath,
        ["scripts/weekly-cast-verify-html.mts", manifest],
        { encoding: "utf8" },
      );
    };
    const passed = await run([weekly, actual, secondActual]);
    assert.equal(passed.status, 0, passed.stderr);
    assert.match(passed.stdout, /週間 1、前日 1/);
    const missing = await run([weekly, actual]);
    assert.equal(missing.status, 1);
    assert.match(missing.stderr, /前日詳細の照合未完了 作品二/);
    const mismatch = await run(
      [{ ...weekly, categoryCounts: { 主要キャスト: 1 } }],
      2,
    );
    assert.equal(mismatch.status, 1);
    assert.match(mismatch.stderr, /週間一覧の公演数/);
    assert.match(mismatch.stderr, /出演者区分別の配役数/);
    assert.match(mismatch.stderr, /前日詳細の照合/);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

const { assessCastHealth, loadCastHealth, castMonitorResponse, castMonitorAuthorized } = await import("../lib/weekly-cast/health.ts");
const { classifyCastFailure } = await import("../lib/weekly-cast/reliability.ts");
function castRun(id,time,extra={}) {
  return { id,mode:"scheduled",started_at:"2026-12-14T"+time+":00.000Z",
    finished_at:"2026-12-14T"+time+":30.000Z",target_count:1,success_count:1,
    failed_count:0,error:null,alert_scope:"both",...extra };
}
function castCoverage(run_id,starts) {
  return { id:run_id+starts,run_id,version_id:"version",error:null,
    observed_at:"2026-12-14T03:30:00.000Z",wc_periods:{kind:"actual",starts} };
}
function castReliabilityDb(rows=[],observations=[]) {
  const config={singleton:true,enabled:true}, calls=[],updates=[];
  const value=(row,path)=>path.split(".").reduce((v,key)=>v?.[key],row);
  const db={rows,observations,config,calls,updates,failTable:null,
    async rpc(name,args) {
      calls.push({rpc:name,args});
      if(name==="wc_begin") return {data:args.p_mode==="scheduled"&&!config.enabled?null:"test-run",error:null};
      return {data:null,error:null};
    },
    from(table) {
      calls.push({table});
      let filters=[],orders=[],first=null,last=null,limit=null,patch=null;
      const get=()=> {
        let data=table==="wc_settings"?[config]:table==="wc_run_summary"||table==="wc_runs"?rows:observations;
        data=data.filter(row=>filters.every(f=>f(row)));
        if(patch) { updates.push({table,patch}); data.forEach(row=>Object.assign(row,patch)); }
        data=[...data].sort((a,b)=>{
          for(const [key,asc] of orders) {const c=String(value(a,key)??"").localeCompare(String(value(b,key)??""));if(c)return asc?c:-c;}return 0;
        });
        if(first!==null)data=data.slice(first,last+1);
        if(limit!==null)data=data.slice(0,limit);
        return db.failTable===table?{data:null,error:{message:"DB unavailable"}}:{data,error:null};
      };
      const q={
        select:()=>q,update:v=>{patch=v;return q},insert:async v=>{calls.push({insert:table,value:v});return {error:null}},
        eq:(k,v)=>{filters.push(r=>value(r,k)===v);return q},
        in:(k,v)=>{filters.push(r=>v.includes(value(r,k)));return q},
        gte:(k,v)=>{filters.push(r=>value(r,k)>=v);return q},
        lte:(k,v)=>{filters.push(r=>value(r,k)<=v);return q},
        gt:(k,v)=>{filters.push(r=>value(r,k)>v);return q},
        lt:(k,v)=>{filters.push(r=>value(r,k)<v);return q},
        is:(k,v)=>{filters.push(r=>(value(r,k)??null)===v);return q},
        not:(k,op,v)=>{assert.equal(op,"is");filters.push(r=>(value(r,k)??null)!==v);return q},
        or:()=>{filters.push(r=>[null,"weekly","both"].includes(r.alert_scope));return q},
        order:(k,opt={})=>{orders.push([k,opt.ascending!==false]);return q},
        limit:n=>{limit=n;return q},
        range:(a,b)=>{calls.push({table,range:[a,b]});first=a;last=b;return q},
        single:async()=>{const r=get();return {...r,data:r.data?.[0]??null}},
        maybeSingle:async()=>{const r=get();return {...r,data:r.data?.[0]??null}},
        then:(yes,no)=>Promise.resolve(get()).then(yes,no)
      };return q;
    }
  };return db;
}

test("temporary and partial failures leave backup attempts available, with bounds and in-flight exclusion",async()=>{
  const at=time=>new Date("2026-12-14T"+time+":00Z");
  const bad=castRun("failed","03:17",{error:"公式サイト HTTP 502",success_count:0,failed_count:1});
  const db=castReliabilityDb([bad]);
  assert.equal(await dueCastScope(db,at("03:47")),"both");
  assert.equal(await dueCastScope(db,at("03:20")),null);
  bad.finished_at=null;assert.equal(await dueCastScope(db,at("03:30")),null);
  assert.equal(await dueCastScope(db,at("03:47")),"both");
  bad.finished_at="2026-12-14T03:18:00Z";
  db.rows.push(castRun("partial","03:47",{error:"一部の公演を取得できませんでした",target_count:2,success_count:1,failed_count:1}));
  assert.equal(await dueCastScope(db,at("04:17")),null);
  assert.equal(await dueCastScope(db,at("05:47")),"both");
  db.failTable="wc_run_summary";await assert.rejects(dueCastScope(db,at("05:47")),/実行枠/);
});
test("yesterday retries continue later on the same day; stale published dates never satisfy coverage",async()=>{
  const at=time=>new Date("2026-12-14T"+time+":00Z");
  const db=castReliabilityDb([castRun("first","03:17")],[castCoverage("first","2026-12-12")]);
  assert.equal(await dueCastScope(db,at("03:47")),"actual");
  db.rows.push(castRun("second","03:47",{alert_scope:"actual",error:"timeout",success_count:0}));
  assert.equal(await dueCastScope(db,at("04:17")),null);
  assert.equal(await dueCastScope(db,at("05:47")),"both");
  db.rows.push(castRun("fixed","05:47"));
  db.observations.push(castCoverage("fixed","2026-12-13"));
  assert.equal(await dueCastScope(db,at("06:17")),null);
  assert.equal(await dueCastScope(db,at("07:17")),"weekly");
  const exhausted=castReliabilityDb(Array.from({length:8},(_,i)=>castRun("bad"+i,"03:"+String(i+10).padStart(2,"0"),{error:"timeout"})));
  assert.equal(await dueCastScope(exhausted,at("14:47")),"weekly");
  assert.equal(await dueCastScope(castReliabilityDb(),at("14:47")),"both");
});
test("access denial and rate limits cannot use a backup slot; disabled settings fail closed",async()=>{
  for(const reason of ["公式サイト HTTP 401","公式サイト HTTP 403","公式サイト HTTP 429","公式サイト HTTP 302","robots.txt の取得条件を満たしていません"]) {
    assert.equal(classifyCastFailure(reason),"stop");
    const db=castReliabilityDb([castRun("blocked","03:17",{error:reason})]);
    assert.equal(await dueCastScope(db,new Date("2026-12-14T03:47:00Z")),null);
    db.config.enabled=false;assert.equal(await dueCastScope(db,new Date("2026-12-14T05:47:00Z")),null);
  }
});
test("robots HTTP 401/403/429 or redirect persist a stop without retries",async t=>{
  const previous=process.env.SHIKI_CAST_SOURCE_REVIEWED;process.env.SHIKI_CAST_SOURCE_REVIEWED="true";
  t.after(()=>{if(previous===undefined)delete process.env.SHIKI_CAST_SOURCE_REVIEWED;else process.env.SHIKI_CAST_SOURCE_REVIEWED=previous;});
  let status=403;const requests=[];
  t.mock.method(globalThis,"fetch",async url=>{requests.push(url);return new Response("blocked",{status,headers:{"Retry-After":"86400"}})});
  for(status of [401,403,429,302]) {
    const db=castReliabilityDb();requests.length=0;
    await assert.rejects(runCast(db,"scheduled",undefined,"both"),new RegExp("HTTP "+status));
    assert.equal(db.config.enabled,false);
    assert.equal(requests.length,1);assert.match(requests[0],/robots.txt$/);
    await runCast(db,"scheduled",undefined,"both");assert.equal(requests.length,1);
  }
});
test("timeout remains a failed run instead of disabling or clearing saved casts",async t=>{
  const previous=process.env.SHIKI_CAST_SOURCE_REVIEWED;process.env.SHIKI_CAST_SOURCE_REVIEWED="true";
  t.after(()=>{if(previous===undefined)delete process.env.SHIKI_CAST_SOURCE_REVIEWED;else process.env.SHIKI_CAST_SOURCE_REVIEWED=previous;});
  const db=castReliabilityDb([castRun("test-run","03:17",{finished_at:null})]);
  t.mock.method(globalThis,"fetch",async()=>{throw new TypeError("fetch failed")});
  await assert.rejects(runCast(db,"scheduled",undefined,"actual"),/fetch failed/);
  assert.equal(db.config.enabled,true);
  assert.equal(classifyCastFailure(db.rows[0].error),"temporary");
  assert(!db.calls.some(x=>x.rpc==="wc_record"));
});

test("three-hour boundary is exact, and partial/import success cannot hide stale collection",()=>{
  const success=castRun("ok","01:59",{finished_at:"2026-12-14T02:00:00Z"});
  const actual=castRun("actual","03:17",{alert_scope:"actual"});
  const input={enabled:true,runs:[success,actual],observations:[castCoverage("actual","2026-12-13")],lastWeeklySuccess:success,lastScheduled:actual};
  assert.equal(assessCastHealth(input,new Date("2026-12-14T04:59:59.999Z")).issues.length,0);
  const issues=assessCastHealth(input,new Date("2026-12-14T05:00:00Z")).issues;
  assert.deepEqual(issues.map(i=>i.key),["weekly-stale"]);
  input.runs.push(castRun("partial","04:58",{error:"partial",success_count:1,target_count:2}));
  input.runs.push(castRun("import","04:59",{mode:"import"}));
  assert(assessCastHealth(input,new Date("2026-12-14T05:00:00Z")).issues.some(i=>i.key==="weekly-stale"));
});
test("external health assessment detects stopped Actions, missing or incomplete actual days, and deliberate pauses",()=>{
  const good=castRun("good","01:00"),partial=castRun("partial","03:17",{error:"partial",target_count:2,success_count:1});
  const imported=castRun("imported","03:30",{mode:"import"});
  const input={enabled:true,runs:[good,partial,imported],
    observations:[castCoverage("good","2026-12-10"),castCoverage("good","2026-12-12"),castCoverage("partial","2026-12-13"),castCoverage("imported","2026-12-13")],
    lastWeeklySuccess:good,lastScheduled:good};
  const result=assessCastHealth(input,new Date("2026-12-14T05:00:00Z"));
  assert(result.issues.some(i=>i.key==="runner-stale"));
  assert.deepEqual(result.missingActualDays,["2026-12-11","2026-12-13"]);
  assert.match(result.issues.find(i=>i.key==="actual-missing:2026-12-13").message,/休演を断定しません/);
  const early=assessCastHealth(input,new Date("2026-12-14T04:29:59Z"));
  assert(!early.issues.some(i=>i.key==="actual-missing:2026-12-13"));
  input.enabled=false;assert.equal(assessCastHealth(input,new Date("2026-12-14T05:00:00Z")).issues.length,0);
  input.runs.push(castRun("blocked","04:00",{error:"公式サイト HTTP 429"}));
  assert.deepEqual(assessCastHealth(input,new Date("2026-12-14T05:00:00Z")).issues.map(i=>i.key),["source-blocked"]);
});
test("health query paginates repeated observations and reports DB failure rather than healthy",async()=>{
  const good=castRun("ok","03:17");
  const observations=Array.from({length:1001},(_,i)=>({...castCoverage("ok",i===1000?"2026-12-13":"2026-12-12"),id:String(i)}));
  const db=castReliabilityDb([good],observations);
  const result=await loadCastHealth(db,new Date("2026-12-14T05:00:00Z"));
  assert.equal(result.issues.length,0);
  assert(db.calls.some(c=>c.table==="wc_observations"&&c.range?.[0]===1000));
  db.failTable="wc_observations";await assert.rejects(loadCastHealth(db),/監視/);
});
test("health endpoint is secret-only, read-only, uncached, and does not leak failures",async()=>{
  const token="a".repeat(64),good=castRun("ok","03:17");
  const request=value=>new Request("https://musical-quiz-delta.vercel.app/cast/weekly/health",{headers:value?{Authorization:"Bearer "+value}:{}});
  const db=castReliabilityDb([good],[castCoverage("ok","2026-12-13")]);
  for(const supplied of [undefined,"bad","a".repeat(65)]) {
    const response=await castMonitorResponse(request(supplied),db,token);
    assert.equal(response.status,401);assert.equal(db.calls.length,0);
  }
  assert.equal(castMonitorAuthorized(request(token),""),false);
  const response=await castMonitorResponse(request(token),db,token);
  assert.equal(response.status,200);assert.match(response.headers.get("cache-control"),/no-store/);
  assert.equal(db.updates.length,0);assert(!db.calls.some(c=>c.rpc||c.insert));
  assert.equal((await castMonitorResponse(request(token),null,token)).status,503);
  db.failTable="wc_settings";
  assert.equal((await castMonitorResponse(request(token),db,token)).status,503);
});

function monitorHarness(code) {
  const properties=new Map([["CAST_MONITOR_SECRET","s".repeat(64)]]),sent=[],triggers=[];
  const state={http:200,issues:[],quota:10,failMail:false,requests:[],now:Date.parse("2026-12-14T05:00:00Z")};
  class FrozenDate extends Date { constructor(...args){super(...(args.length?args:[state.now]));}static now(){return state.now;} }
  const context={Date:FrozenDate,console,
    PropertiesService:{getUserProperties:()=>({getProperty:k=>properties.get(k)||null,setProperty:(k,v)=>properties.set(k,v)}),getScriptProperties:()=>({getProperty:k=>properties.get(k)||null})},
    Session:{getEffectiveUser:()=>({getEmail:()=>"owner@example.test"})},
    LockService:{getUserLock:()=>({tryLock:()=>true,releaseLock:()=>{}})},
    UrlFetchApp:{fetch:(url,options)=>{state.requests.push({url,options});return {getResponseCode:()=>state.http,getContentText:()=>JSON.stringify({version:1,checkedAt:new Date(state.now).toISOString(),issues:state.issues})}}},
    MailApp:{getRemainingDailyQuota:()=>state.quota,sendEmail:mail=>{if(state.failMail)throw Error("mail failed");sent.push(mail)}},
    ScriptApp:{getProjectTriggers:()=>[...triggers],deleteTrigger:t=>triggers.splice(triggers.indexOf(t),1),
      newTrigger:handler=>({timeBased:()=>({everyMinutes:n=>({create:()=>{assert.equal(n,15);const id=String(triggers.length+1);const t={getHandlerFunction:()=>handler,getUniqueId:()=>id};triggers.push(t);return t}})})})}
  };vm.createContext(context);vm.runInContext(code,context);return {context,state,properties,sent,triggers};
}
test("independent monitor sends once per incident, retains state across outages, and re-alerts after recovery",async()=>{
  const h=monitorHarness(await readFile(new URL("../public/downloads/weekly-cast-monitor.gs",import.meta.url),"utf8"));
  h.state.issues=[{key:"weekly-stale",message:"最終成功から3時間以上"}];
  h.context.checkCastAcquisition();h.context.checkCastAcquisition();assert.equal(h.sent.length,1);
  h.state.http=503;h.context.checkCastAcquisition();h.context.checkCastAcquisition();assert.equal(h.sent.length,2);
  h.state.http=200;h.context.checkCastAcquisition();assert.equal(h.sent.length,2);
  h.state.issues=[];h.context.checkCastAcquisition();
  h.state.issues=[{key:"weekly-stale",message:"最終成功から3時間以上"}];h.context.checkCastAcquisition();assert.equal(h.sent.length,3);
  assert(h.state.requests.every(r=>r.url==="https://musical-quiz-delta.vercel.app/cast/weekly/health"));
  assert(h.sent.every(m=>m.to==="owner@example.test"&&!m.body.includes("s".repeat(64))));
});
test("independent monitor retries unsent alerts, setup is idempotent, and other triggers survive",async()=>{
  const h=monitorHarness(await readFile(new URL("../public/downloads/weekly-cast-monitor.gs",import.meta.url),"utf8"));
  const other={getHandlerFunction:()=>"syncPersonalCalendar",getUniqueId:()=>"other"};h.triggers.push(other);
  h.context.setupCastAcquisitionMonitor();h.context.setupCastAcquisitionMonitor();assert.equal(h.triggers.length,2);
  h.state.issues=[{key:"actual-missing:2026-12-13",message:"前日実績を未確認"}];
  h.state.quota=0;assert.throws(()=>h.context.checkCastAcquisition(),/送信枠/);assert(!h.properties.has("CAST_MONITOR_NOTIFIED"));
  h.state.quota=1;h.state.failMail=true;assert.throws(()=>h.context.checkCastAcquisition(),/mail failed/);assert(!h.properties.has("CAST_MONITOR_NOTIFIED"));
  h.state.failMail=false;h.context.checkCastAcquisition();assert.equal(h.sent.length,1);
  h.context.stopCastAcquisitionMonitor();assert.deepEqual(h.triggers,[other]);
  h.state.http=401;assert.throws(()=>h.context.setupCastAcquisitionMonitor(),/401/);assert.deepEqual(h.triggers,[other]);
});

test("dated pending performers coexist with multiple named actors across productions", () => {
  for (const [work, role] of [["アナと雪の女王", "アナ"], ["検証用の別作品", "役二"]]) {
    const html = markup.replace("検証用作品", work).replace("役一", role)
      .replace("2026/12/09", "2026/12/17")
      .replace("甲　（7日（月）昼，9日（夜））<br>己（10日～13日）",
        "町島 智子（16日）<br>荒巻 くるみ（17日）<br>未定（18日〜20日）");
    const [parsed] = parseCastPage(html, target);
    const cast = parsed.entries.filter(e => e.role === role);
    assert.deepEqual(cast.map(e => e.actor), ["町島 智子", "荒巻 くるみ", ""]);
    assert.equal(cast[2].raw, "未定（18日〜20日）");
    assert.deepEqual(cast[2].slots, [18,19,20].map(n => ({date:"2026-12-"+n, session:null})));
    assert.equal(castForDate(cast, "2026-12-17").confirmed[0].actor, "荒巻 くるみ");
    assert.equal(castForDate(cast, "2026-12-17").pending.length, 0);
    assert.equal(castForDate(cast, "2026-12-18").confirmed.length, 0);
    assert.equal(castForDate(cast, "2026-12-18").pending.length, 1);
    assert.equal(castForDate(cast, "2026-12-18", "夜").pending.length, 0);
    assert.equal(castForDate(cast, "2026-12-18", "夜").uncertain[0].actor, "");
    const previous = [{...cast[0], slots:[]}];
    assert.match(changeLabels(previous, cast), /配役未定/);
    const continued = html.replace("<br>未定（18日〜20日）",
      '</td></tr><tr><td class="top"></td><td>未定（18日〜20日）');
    assert.deepEqual(parseCastPage(continued,target)[0].entries,parsed.entries);
  }
});
test("pending schedules preserve raw unknown text, explicit sessions and year boundaries", () => {
  const row = raw => ({category:"主要キャスト",role:"主人公",actor:"",raw});
  const cast = raw => normalizeSheet({...sheet, entries:[row(raw)]}).entries[0];
  assert.deepEqual(cast("未定（9日（夜））").slots, [{date:"2026-12-09",session:"夜"}]);
  for (const raw of ["未定（9日、調整中）","未定（15日）","未定（7日（火））"]) {
    assert.equal(cast(raw).raw,raw);
    assert.deepEqual(cast(raw).slots,[]);
  }
  const rollover = normalizeSheet({...sheet, starts:"2026-12-28",ends:"2027-01-03",entries:[row("未定（12月31日〜1月2日）")]});
  assert.deepEqual(rollover.entries[0].slots.map(s=>s.date),["2026-12-31","2027-01-01","2027-01-02"]);
  assert.throws(()=>normalizeSheet({...sheet,kind:"actual",starts,ends:starts,entries:[row("未定（7日）")]}));
  assert.throws(()=>normalizeSheet({...sheet,entries:[{...row("未定（7日）"),role:""}]}));
});
for(const oldDefaults of [false,true]) test("dated pending casts survive persistence, diff, duplicate import and resolution ("+oldDefaults+")",async()=>{
 const db=new PGlite();
 try {
  await db.exec("create role anon; create role authenticated; create role service_role bypassrls; grant usage on schema public to anon,authenticated,service_role");
  if(oldDefaults)await db.exec("alter default privileges in schema public grant all on tables to anon,authenticated,service_role");
  for(const sql of [migration,favoriteMigration,repairMigration,orderMigration,alertsMigration])await db.exec(sql);
  await db.exec("set role service_role");
  const scalar=async(sql,args=[])=>Object.values((await db.query(sql,args)).rows[0])[0];
  const actor=(actor,raw)=>({category:"主要キャスト",role:"主人公",actor,raw});
  const save=async(entries)=>{
   const id=await scalar("select wc_begin('import')");
   await db.query("update wc_runs set mode='manual',target_count=1,alert_scope='weekly' where id=$1",[id]);
   const s=normalizeSheet({...sheet,starts:"2026-12-14",ends:"2026-12-20",entries});
   await db.query("select wc_record($1,$2)",[id,JSON.stringify(s)]);
   await db.query("update wc_runs set finished_at=now() where id=$1",[id]);
  };
  await save([actor("町島 智子","（16日〜20日）")]);
  const mixed=[actor("町島 智子","（16日）"),actor("荒巻 くるみ","（17日）"),actor("","未定（18日〜20日）")];
  await save(mixed);
  const before=await scalar("select count(*)::int from wc_versions");
  assert.equal(before,2);
  assert.equal(await scalar("select count(*)::int from wc_alerts"),1);
  assert.equal(await scalar("select e->>'raw' from wc_alerts, lateral jsonb_array_elements(changes->0->'after') e where e->>'actor'=''"),"未定（18日〜20日）");
  assert.equal(await scalar("select count(*)::int from wc_search where actor='' and day='2026-12-18'"),1);
  await save([...mixed].reverse());
  assert.equal(await scalar("select count(*)::int from wc_versions"),before);
  assert.equal(await scalar("select count(*)::int from wc_alerts"),1);
  await save([mixed[0],mixed[1],actor("新出演者","（18日〜20日）")]);
  assert.equal(await scalar("select count(*)::int from wc_versions"),3);
  assert.equal(await scalar("select count(*)::int from wc_alerts"),2);
  assert.equal(await scalar("select count(*)::int from wc_changes"),2);
  assert.equal(await scalar("select count(*)::int from wc_versions where entries @> $1::jsonb",[JSON.stringify([{actor:"",raw:"未定（18日〜20日）"}])]),1);
 }finally{await db.close()}
});

test("role-free ensembles and parallel role tables use validated structure, never discard unknown labels",()=>{
 const rolefree=previousMarkup.replace(/<table class="inTable">[\s\S]*?<\/table>/,"");
 // An empty layout row left by the source is not an ensemble and stays an error.
 assert.throws(()=>parseCastPage(rolefree,previousTarget),/出演者区分/);
 const ensembles=previousMarkup.replace(/<tr><td colspan="2">\s*<table class="inTable">[\s\S]*?<\/table><\/td><\/tr>/,"");
 const sheets=parseCastPage(ensembles,previousTarget);
 assert.equal(sheets[0].entries.length,4);
 assert.equal(sheets[0].entries[0].category,"男性アンサンブル");
 const parallel=markup.replace(
  /<td colspan="2">\s*<table class="inTable">/,
  '<td><table class="inTable"><tr><td class="top">別役</td><td>別俳優</td></tr></table></td><td><table class="inTable">');
 assert.ok(parseCastPage(parallel,target)[0].entries.some(e=>e.actor==="別俳優"));
 assert.throws(()=>parseCastPage(parallel.replace(">別役</td>",">別役</td>").replace("</table></td><td>","</table>（夜公演）</td><td>"),target),/周辺/);
});
