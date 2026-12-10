import { load } from "cheerio";
import { sourceUrl } from "./model.ts";
import { castDetailTarget, parseCastPage } from "./source.ts";

export function readCapturedHtml(contents: string, expectedUrl?: string) {
  const declaredUrl = contents
    .slice(0, 1024)
    .match(/<!-- saved from url=\(\d+\)(https?:\/\/[^\s]+) -->/)?.[1];
  const savedUrl = declaredUrl && sourceUrl(declaredUrl);
  const suppliedUrl = expectedUrl?.trim() && sourceUrl(expectedUrl.trim());
  if (savedUrl && suppliedUrl && savedUrl !== suppliedUrl)
    throw new Error("保存元と入力した公式 URL が一致しません");

  // Chrome saves View Source as a syntax-highlighted table.
  const $ = load(contents);
  if (!$("body > .line-gutter-backdrop").length)
    return { html: contents, url: savedUrl || suppliedUrl };
  if (!savedUrl)
    throw new Error("Chrome ソース表示の保存元 URL を確認できません");
  const lines = $("body > .source-container table td.line-content")
    .map((_, cell) => $(cell).text())
    .get();
  if (!lines.length)
    throw new Error("Chrome ソース表示の HTML を復元できません");
  return { html: lines.join("\n"), url: savedUrl };
}

export function parseCapturedCastPage(contents: string, expectedUrl?: string) {
  const { html, url } = readCapturedHtml(contents, expectedUrl);
  if (!url)
    throw new Error("HTML を保存した公式ページの URL を入力してください");
  return parseCastPage(html, castDetailTarget(url));
}
