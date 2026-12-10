import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { basename, dirname, join } from "node:path";
import { isDeepStrictEqual } from "node:util";
import { load } from "cheerio";
import { type Entry, sourceUrl } from "../lib/weekly-cast/model.ts";
import {
  discover,
  INDEX,
  parseCastPage,
  type Target,
} from "../lib/weekly-cast/source.ts";

type Fixture = Target & {
  file: string;
  starts: string;
  ends: string;
  work: string;
  performance?: string;
  categoryCounts: Record<string, number>;
  samples: Entry[];
};
type Manifest = { index: string; weeklyCount: number; details: Fixture[] };

async function verify(manifestPath: string) {
  const dir = dirname(manifestPath);
  async function readHtml(file: string, expectedUrl: string) {
    assert(
      typeof file === "string" &&
        file.length &&
        file === basename(file) &&
        /\.html?$/i.test(file),
      "HTML ファイル名は manifest.json と同じフォルダ内で指定してください",
    );
    const html = new TextDecoder("utf-8", { fatal: true }).decode(
      await readFile(join(dir, file)),
    );
    const $ = load(html);
    if (!$("body > .line-gutter-backdrop").length) return html;
    const savedUrl = html.match(
      /<!-- saved from url=\(\d+\)(https:\/\/[^\s]+) -->/,
    )?.[1];
    assert(
      savedUrl && sourceUrl(savedUrl) === expectedUrl,
      "Chrome ソース表示の保存元 URL が一致しません",
    );
    const lines = $("body > .source-container table td.line-content")
      .map((_, cell) => $(cell).text())
      .get();
    assert(lines.length, "Chrome ソース表示の HTML を復元できません");
    return lines.join("\n");
  }
  const manifest = JSON.parse(await readFile(manifestPath, "utf8")) as Manifest;
  assert(
    Number.isSafeInteger(manifest.weeklyCount) && manifest.weeklyCount > 0,
    "weeklyCount は目視で数えた正の整数を指定してください",
  );
  assert(
    Array.isArray(manifest.details),
    "details に詳細ページの照合データを指定してください",
  );
  const targets = discover(await readHtml(manifest.index, INDEX));
  const weekly = targets.filter((target) => target.kind === "weekly");
  const actual = targets.filter((target) => target.kind === "actual");
  const errors: string[] = [];

  if (weekly.length !== manifest.weeklyCount)
    errors.push(
      `週間一覧の公演数が目視と一致しません（解析 ${weekly.length}、目視 ${manifest.weeklyCount}）`,
    );
  console.log(`一覧の検出数 週間 ${weekly.length}、前日 ${actual.length}`);

  const verified = new Set<string>();
  const verifiedUrls = new Set<string>();
  const parsed = new Map<
    string,
    { file: string; sheets: ReturnType<typeof parseCastPage> }
  >();
  const sheetKey = (url: string, performance: string) =>
    url + "#" + performance;
  for (const fixture of manifest.details) {
    try {
      const url = sourceUrl(fixture.url);
      const target = targets.find(
        (t) => t.url === url && t.kind === fixture.kind,
      );
      assert(target, "一覧の掲載リンク・情報種別と一致しません");
      let source = parsed.get(url);
      if (!source) {
        source = {
          file: fixture.file,
          sheets: parseCastPage(await readHtml(fixture.file, url), target),
        };
        parsed.set(url, source);
      }
      assert.equal(
        source.file,
        fixture.file,
        "同じ URL の照合には同じ保存ファイルを指定してください",
      );
      const matches = source.sheets.filter(
        (sheet) =>
          sheet.work === fixture.work &&
          (!fixture.performance || sheet.performance === fixture.performance),
      );
      assert.equal(matches.length, 1, "照合する公演を一意に特定できません");
      const sheet = matches[0];
      const key = sheetKey(url, sheet.performance);
      assert(!verified.has(key), "同じ公演の照合が重複しています");
      assert.equal(sheet.starts, fixture.starts, "掲載開始日が一致しません");
      assert.equal(sheet.ends, fixture.ends, "掲載終了日が一致しません");
      const counts = new Map<string, number>();
      for (const entry of sheet.entries)
        counts.set(entry.category, (counts.get(entry.category) ?? 0) + 1);
      assert.deepEqual(
        Object.fromEntries(counts),
        fixture.categoryCounts,
        "出演者区分別の配役数が一致しません",
      );
      assert(
        Array.isArray(fixture.samples) && fixture.samples.length,
        "照合する配役行を1件以上指定してください",
      );
      for (const entry of fixture.samples)
        assert(
          sheet.entries.some((actual) => isDeepStrictEqual(actual, entry)),
          "照合用の配役行・原表記・日時が一致しません",
        );
      verified.add(key);
      verifiedUrls.add(url);
      console.log(`照合済み ${sheet.performance} ${sheet.entries.length} 件`);
    } catch (error) {
      errors.push(
        `${fixture.file}: ${error instanceof Error ? error.message : "詳細の解析に失敗しました"}`,
      );
    }
  }
  for (const target of weekly) {
    if (!verifiedUrls.has(target.url))
      errors.push("週間詳細の照合未完了 " + target.url);
  }
  for (const target of actual) {
    const source = parsed.get(target.url);
    if (!source) {
      errors.push("前日詳細の照合が1件も完了していません");
      continue;
    }
    for (const sheet of source.sheets) {
      if (!verified.has(sheetKey(target.url, sheet.performance)))
        errors.push("前日詳細の照合未完了 " + sheet.performance);
    }
  }
  if (errors.length) throw new Error(errors.join("\n"));
  console.log("掲載一覧と指定した全詳細の照合が完了しました。");
}

try {
  const manifest = process.argv[2];
  if (!manifest)
    throw new Error(
      "使い方: node scripts/weekly-cast-verify-html.mts /path/to/manifest.json",
    );
  await verify(manifest);
} catch (error) {
  console.error(
    error instanceof Error ? error.message : "保存HTMLの照合に失敗しました",
  );
  process.exitCode = 1;
}
