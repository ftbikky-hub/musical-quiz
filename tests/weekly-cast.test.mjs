import { test } from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { PGlite } from "@electric-sql/pglite";
import {
  normalizeSheet,
  parseSlots,
  changeLabels,
  mondayOf,
  tokyoDay,
} from "../lib/weekly-cast/model.ts";
import {
  discover,
  parseDetail,
  officialReader,
} from "../lib/weekly-cast/source.ts";
import { runCast } from "../lib/weekly-cast/run.ts";

const starts = "2026-12-07",
  ends = "2026-12-13";
const target = { kind: "weekly", url: "https://www.shiki.jp/cast/example-a" };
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
const markup =
  "<main><dl><dt>対象週</dt><dd>" +
  sheet.periodRaw +
  "</dd><dt>作品名</dt><dd>検証用作品</dd><dt>公演名</dt><dd>テスト公演</dd></dl><table><tr><th>出演者区分</th><th>役名</th><th>俳優名</th><th>出演予定日</th></tr>" +
  sheet.entries
    .map(
      (x) =>
        "<tr><td>" +
        x.category +
        "</td><td>" +
        x.role +
        "</td><td>" +
        x.actor +
        "</td><td>" +
        x.raw +
        "</td></tr>",
    )
    .join("") +
  "</table></main>";
test("semantic sample: discover all linked shows once and distinguish previous-day pages", () => {
  const list =
    '<main><h2>週間予定キャスト</h2><a href="/cast/a">作品A</a><a href="/cast/b">作品B</a><a href="/cast/a">A</a><h2>前日キャスト</h2><a href="/cast/other">前日</a></main>';
  assert.deepEqual(
    discover(list).map((t) => [new URL(t.url).pathname, t.kind]),
    [
      ["/cast/a", "weekly"],
      ["/cast/b", "weekly"],
      ["/cast/other", "actual"],
    ],
  );
  assert.throws(() => discover("<main>お知らせ</main>"));
  assert.throws(() => discover(list.replace("/cast/other", "/cast/a")));
});
test("semantic sample: named cast, ensembles, choir, other categories and actuals", () => {
  const out = parseDetail(markup, target);
  assert.equal(out.entries.length, 5);
  assert.deepEqual(
    out.entries.map((e) => e.category).sort(),
    sheet.entries.map((e) => e.category).sort(),
  );
  const actual = parseDetail(
    markup
      .replace("対象週", "公演日")
      .replace(sheet.periodRaw, "2026年12月09日"),
    { ...target, kind: "actual" },
  );
  assert.equal(actual.starts, actual.ends);
  assert.deepEqual(actual.entries.find((e) => e.actor === "乙").slots, [
    { date: "2026-12-09", session: null },
  ]);
  for (const bad of [
    markup.replace("俳優名", "新列"),
    markup.replace(
      "</main>",
      "<section>新形式のクワイヤ　見本 花子</section></main>",
    ),
    markup.replace("<td>甲", "<td>甲<br>乙"),
    markup.replace("2026年", ""),
    markup.replace("<td>戊", "<td>"),
    markup.replace("</main>", "<table><tr><td>未知</td></tr></table></main>"),
  ])
    assert.throws(() => parseDetail(bad, target));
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
        const access = {
          wc_runs: ["SELECT", "INSERT", "UPDATE"],
          wc_settings: ["SELECT", "UPDATE"],
          wc_productions: ["SELECT", "INSERT"],
          wc_periods: ["SELECT", "INSERT"],
          wc_versions: ["SELECT", "INSERT"],
          wc_changes: ["SELECT", "INSERT"],
          wc_observations: ["SELECT", "INSERT"],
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
        assert.equal(await scalar("select wc_begin('scheduled')"), null);
        const begin = () => scalar("select wc_begin('import')");
        const finish = (id) =>
          db.query(
            "update wc_runs set finished_at=now(),target_count=1 where id=$1",
            [id],
          );
        const write = (id, s) =>
          db.query("select wc_record($1,$2)", [id, JSON.stringify(s)]);
        async function record(s) {
          const id = await begin();
          await write(id, normalizeSheet(s));
          await finish(id);
        }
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
        await record({
          ...sheet,
          starts: "2026-12-14",
          ends: "2026-12-20",
          periodRaw: "12月14日〜20日",
        });
        await record({
          ...sheet,
          kind: "actual",
          starts: "2026-12-09",
          ends: "2026-12-09",
          periodRaw: "12月9日",
        });
        assert.equal(await scalar("select count(*)::int from wc_current"), 3);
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
