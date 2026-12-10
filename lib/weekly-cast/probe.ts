import { sourceUrl } from "./model.ts";
import { createRobotsReader, INDEX } from "./source.ts";

type Stage = "robots" | "index" | "detail";
type Reply = { stage: Stage; status: number; contentType: string };

export async function probeCastHttp(detailUrl: string) {
  if (process.env.SHIKI_CAST_PROBE_APPROVED !== "true") {
    throw new Error(
      "利用条件の確認後に SHIKI_CAST_PROBE_APPROVED を設定してください",
    );
  }
  const detail = sourceUrl(detailUrl);
  if (detail === INDEX)
    throw new Error("公式キャスト詳細ページの URL が必要です");

  const replies: Reply[] = [];
  const stages: Stage[] = ["robots", "index", "detail"];
  let stage: Stage = "robots";
  const observe = (status: number, contentType: string) => {
    replies.push({ stage, status, contentType });
    if (status < 200 || status >= 300) return;
    const mediaType = contentType.split(";")[0].trim().toLowerCase();
    const expected =
      stage === "robots"
        ? ["text/plain"]
        : ["text/html", "application/xhtml+xml"];
    if (!expected.includes(mediaType))
      throw new Error("応答の Content-Type が想定外です");
  };
  try {
    const read = await createRobotsReader(observe);
    const urls = [INDEX, detail];
    for (const [index, url] of urls.entries()) {
      stage = stages[index + 1];
      await read(url, observe);
    }
    return { ok: true as const, replies };
  } catch (error) {
    const message = error instanceof Error ? error.message : "取得エラー";
    const cause = error instanceof Error ? error.cause : undefined;
    const transportCode =
      cause && typeof cause === "object" && "code" in cause
        ? String(cause.code)
        : undefined;
    return { ok: false as const, stage, replies, message, transportCode };
  }
}
