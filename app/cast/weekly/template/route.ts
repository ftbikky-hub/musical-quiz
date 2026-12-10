import { ownerDatabase } from "@/lib/weekly-cast/owner";
export async function GET() {
  if (!(await ownerDatabase())) return new Response(null, { status: 403 });
  return new Response(
    JSON.stringify(
      {
        kind: "weekly",
        starts: "2026-12-07",
        ends: "2026-12-13",
        periodRaw: "",
        work: "",
        performance: "",
        city: "",
        theater: "",
        updatedRaw: "",
        url: "",
        entries: [{ category: "主要キャスト", role: "", actor: "", raw: "" }],
      },
      null,
      2,
    ),
    {
      headers: {
        "Content-Disposition": 'attachment; filename="cast-import.json"',
        "Content-Type": "application/json; charset=utf-8",
        "Cache-Control": "private, no-store",
      },
    },
  );
}
