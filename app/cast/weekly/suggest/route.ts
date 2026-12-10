import { ownerDatabase } from "@/lib/weekly-cast/owner";
export async function GET(request: Request) {
  const db = await ownerDatabase();
  if (!db) return new Response(null, { status: 403 });
  const q = new URL(request.url).searchParams,
    field = q.get("field"),
    term = q.get("q")?.trim() ?? "";
  if (
    !["actor", "work", "role"].includes(field ?? "") ||
    !term ||
    term.length > 100
  )
    return Response.json([]);
  const { data, error } = await db.rpc("wc_suggest", {
    field_name: field,
    term,
  });
  if (error) return new Response(null, { status: 503 });
  return Response.json(
    data.map((r: { label: string }) => r.label),
    { headers: { "Cache-Control": "private, no-store" } },
  );
}
