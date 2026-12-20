import { supabase } from "./client";
import {resumeStore} from "@/lib/theater-resume/store";
import type {
  TheaterLogWithRelations,
  TheaterLogYearStat,
  TheaterLogWorkStat,
  TheaterLogTheaterStat,
  TheaterLogActorStat,
  TheaterLogUserRanking,
  TheaterLogRatingGap,
  Profile,
} from "./types";

export type TheaterLogFilters = {
  from?: string;
  to?: string;
  work?: string;
  theater?: string;
  actor?: string;
};

/**
 * 検索画面向けの一覧取得。キャスト・写真をjoinし、観劇日の新しい順に返す。
 * 俳優名で絞り込む場合は、キャストを inner join にして該当行だけに絞る。
 */
export async function fetchTheaterLogs(
  filters: TheaterLogFilters
): Promise<TheaterLogWithRelations[]> {
  const {db,userId}=await resumeStore();
  const castsRelation = filters.actor
    ? "casts:theater_log_casts!inner(*)"
    : "casts:theater_log_casts(*)";

  let query = db
    .from("theater_logs")
    .select(`*, ${castsRelation}, photos:theater_log_photos(*)`)
    .eq("user_id",userId).order("watched_on", { ascending: false });

  if (filters.from) query = query.gte("watched_on", filters.from);
  if (filters.to) query = query.lte("watched_on", filters.to);
  if (filters.work) query = query.ilike("work_title", `%${filters.work}%`);
  if (filters.theater) query = query.ilike("theater", `%${filters.theater}%`);
  if (filters.actor) {
    query = query.ilike("casts.actor_name", `%${filters.actor}%`);
  }

  const { data, error } = await query;
  if (error) throw error;

  const rows = (data ?? []) as unknown as TheaterLogWithRelations[];
  return rows.map((row) => ({
    ...row,
    casts: [...row.casts].sort((a, b) => a.sort_order - b.sort_order),
    photos: [...row.photos].sort((a, b) => a.sort_order - b.sort_order),
  }));
}

export async function fetchTheaterLogById(
  id: string
): Promise<TheaterLogWithRelations | null> {
  const {db,userId}=await resumeStore();
  const { data, error } = await db
    .from("theater_logs")
    .select(
      "*, casts:theater_log_casts(*), photos:theater_log_photos(*), companions:theater_log_companions(*)"
    )
    .eq("id", id).eq("user_id",userId)
    .maybeSingle();

  if (error) throw error;
  if (!data) return null;

  const row = data as unknown as TheaterLogWithRelations;
  return {
    ...row,
    casts: [...row.casts].sort((a, b) => a.sort_order - b.sort_order),
    photos: [...row.photos].sort((a, b) => a.sort_order - b.sort_order),
  };
}

export async function fetchStatsTotal(): Promise<number> {
  const { count, error } = await supabase
    .from("theater_logs")
    .select("*", { count: "exact", head: true });
  if (error) throw error;
  return count ?? 0;
}

export async function fetchStatsByYear(): Promise<TheaterLogYearStat[]> {
  const { data, error } = await supabase.rpc("theater_log_stats_by_year");
  if (error) throw error;
  return (data ?? []) as TheaterLogYearStat[];
}

export async function fetchStatsByWork(): Promise<TheaterLogWorkStat[]> {
  const { data, error } = await supabase.rpc("theater_log_stats_by_work");
  if (error) throw error;
  return (data ?? []) as TheaterLogWorkStat[];
}

export async function fetchStatsByTheater(): Promise<TheaterLogTheaterStat[]> {
  const { data, error } = await supabase.rpc("theater_log_stats_by_theater");
  if (error) throw error;
  return (data ?? []) as TheaterLogTheaterStat[];
}

export async function fetchStatsByActor(): Promise<TheaterLogActorStat[]> {
  const { data, error } = await supabase.rpc("theater_log_stats_by_actor");
  if (error) throw error;
  return (data ?? []) as TheaterLogActorStat[];
}

export async function fetchRankingByUser(): Promise<TheaterLogUserRanking[]> {
  const { data, error } = await supabase.rpc("theater_log_ranking_by_user");
  if (error) throw error;
  return (data ?? []) as TheaterLogUserRanking[];
}

export async function fetchRatingGapRanking(): Promise<TheaterLogRatingGap[]> {
  const { data, error } = await supabase.rpc("theater_log_rating_gap_ranking");
  if (error) throw error;
  return (data ?? []) as TheaterLogRatingGap[];
}

export async function fetchAllProfiles(): Promise<Profile[]> {
  const { data, error } = await supabase
    .from("profiles")
    .select("id, display_name, avatar_url")
    .order("display_name");
  if (error) throw error;
  return (data ?? []) as Profile[];
}
