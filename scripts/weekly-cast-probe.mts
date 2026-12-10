import { probeCastHttp } from "../lib/weekly-cast/probe.ts";

try {
  const detail = process.env.SHIKI_CAST_PROBE_DETAIL_URL;
  if (!detail)
    throw new Error(
      "SHIKI_CAST_PROBE_DETAIL_URL に公式詳細ページを指定してください",
    );
  const result = await probeCastHttp(detail);
  console.log(JSON.stringify(result, null, 2));
  if (!result.ok) process.exitCode = 1;
} catch (error) {
  console.error(
    error instanceof Error ? error.message : "接続試験の設定エラー",
  );
  process.exitCode = 1;
}
