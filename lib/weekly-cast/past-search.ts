import "server-only";
import { supabase } from "@/lib/supabase/client";

type Appearance = {
  performer: { name: string };
  role: { role_name: string; role_group: string };
  performance: {
    id: number;
    performance_date: string;
    session: string | null;
    work: { title: string };
    theater: { region: string | null };
  };
};

// The existing cast archive is readable with its public client. Keep its own date, source and detail links.
export async function searchPast(
  filters: Record<string, string>,
  offset: number,
) {
  let query = supabase
    .from("cast_appearances")
    .select(
      "id,role:cast_roles!inner(role_name,role_group),performer:cast_performers!inner(name),performance:cast_performances!inner(id,performance_date,session,work:shiki_works!inner(title),theater:shiki_theaters!inner(region))",
    );
  const columns = {
    actor: "performer.name",
    role: "role.role_name",
    work: "performance.work.title",
    city: "performance.theater.region",
  };
  for (const [key, column] of Object.entries(columns)) {
    if (filters[key])
      query = query.ilike(
        column,
        "%" + filters[key].replace(/[\\%_]/g, "\\$&") + "%",
      );
  }
  if (filters.category) {
    const groups = Object.entries({
      lead: "主要キャスト",
      ensemble: "アンサンブル",
    })
      .filter(([, label]) => label.includes(filters.category))
      .map(([group]) => group);
    if (!groups.length) return { data: [], error: null };
    query = query.in("role.role_group", groups);
  }
  if (filters.start)
    query = query.gte("performance.performance_date", filters.start);
  if (filters.end)
    query = query.lte("performance.performance_date", filters.end);
  const { data, error } = await query
    .order("performance(performance_date)", { ascending: false })
    .order("id")
    .range(offset, offset + 50);
  return {
    error,
    data: ((data ?? []) as unknown as Appearance[]).map(
      ({ performer, role, performance: p }) => ({
        id: String(p.id),
        kind: "legacy",
        work: p.work.title,
        actor: performer.name,
        role: role.role_name,
        category: role.role_group === "lead" ? "主要キャスト" : "アンサンブル",
        city: p.theater.region,
        starts: p.performance_date,
        ends: p.performance_date,
        day: p.performance_date,
        session: p.session,
        raw: "",
      }),
    ),
  };
}
