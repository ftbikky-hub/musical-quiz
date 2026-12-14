"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import type {
  CastPerformer,
  WeeklyCastHistoryRow,
} from "@/lib/supabase/types";
import { fmtYMD } from "@/lib/date-utils";

type Kind = "all" | "actual" | "weekly";

export default function AutoCastHistoryTab({
  rows,
  performers,
}: {
  rows: WeeklyCastHistoryRow[];
  performers: CastPerformer[];
}) {
  const [actor, setActor] = useState("");
  const [work, setWork] = useState("");
  const [role, setRole] = useState("");
  const [kind, setKind] = useState<Kind>("all");
  const [start, setStart] = useState("");
  const [end, setEnd] = useState("");
  const performerIds = useMemo(
    () => new Map(performers.map((performer) => [performer.name, performer.id])),
    [performers],
  );
  const works = useMemo(
    () => [...new Set(rows.map((row) => row.work))].sort((a, b) => a.localeCompare(b, "ja")),
    [rows],
  );
  const filtered = useMemo(() => {
    const includes = (value: string, query: string) =>
      !query.trim() || value.includes(query.trim());
    return rows.filter((row) => {
      const day = row.day ?? row.starts;
      return (
        includes(row.actor, actor) &&
        includes(row.work, work) &&
        includes(row.role || row.category, role) &&
        (kind === "all" || row.kind === kind) &&
        (!start || day >= start) &&
        (!end || day <= end)
      );
    });
  }, [actor, end, kind, role, rows, start, work]);

  return (
    <section className="flex flex-col gap-4">
      <div className="rounded-xl border border-neutral-200 bg-white p-5">
        <div className="mb-3 flex flex-wrap items-baseline justify-between gap-2">
          <div>
            <h2 className="text-base font-bold">自動取得キャスト</h2>
            <p className="mt-1 text-xs text-neutral-500">
              週間予定と前日実績を、既存の過去キャストと横断して確認できます。
            </p>
          </div>
          <span className="text-xs text-neutral-400">全{rows.length}件</span>
        </div>
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          <label className="text-xs font-bold text-neutral-500">
            俳優名
            <input
              value={actor}
              onChange={(event) => setActor(event.target.value)}
              className="mt-1 w-full rounded-lg border border-neutral-200 px-3 py-2 text-sm font-normal outline-none focus:border-neutral-400"
              placeholder="例：藤原"
            />
          </label>
          <label className="text-xs font-bold text-neutral-500">
            作品名
            <select
              value={work}
              onChange={(event) => setWork(event.target.value)}
              className="mt-1 w-full rounded-lg border border-neutral-200 bg-white px-3 py-2 text-sm font-normal outline-none focus:border-neutral-400"
            >
              <option value="">すべての作品</option>
              {works.map((value) => <option key={value} value={value}>{value}</option>)}
            </select>
          </label>
          <label className="text-xs font-bold text-neutral-500">
            役名
            <input
              value={role}
              onChange={(event) => setRole(event.target.value)}
              className="mt-1 w-full rounded-lg border border-neutral-200 px-3 py-2 text-sm font-normal outline-none focus:border-neutral-400"
              placeholder="例：タング"
            />
          </label>
          <label className="text-xs font-bold text-neutral-500">
            情報種別
            <select
              value={kind}
              onChange={(event) => setKind(event.target.value as Kind)}
              className="mt-1 w-full rounded-lg border border-neutral-200 bg-white px-3 py-2 text-sm font-normal outline-none focus:border-neutral-400"
            >
              <option value="all">すべて</option>
              <option value="actual">前日実績</option>
              <option value="weekly">週間予定</option>
            </select>
          </label>
          <label className="text-xs font-bold text-neutral-500">
            開始日
            <input
              type="date"
              value={start}
              onChange={(event) => setStart(event.target.value)}
              className="mt-1 w-full rounded-lg border border-neutral-200 px-3 py-2 text-sm font-normal outline-none focus:border-neutral-400"
            />
          </label>
          <label className="text-xs font-bold text-neutral-500">
            終了日
            <input
              type="date"
              value={end}
              onChange={(event) => setEnd(event.target.value)}
              className="mt-1 w-full rounded-lg border border-neutral-200 px-3 py-2 text-sm font-normal outline-none focus:border-neutral-400"
            />
          </label>
        </div>
      </div>

      {!rows.length ? (
        <p className="rounded-xl border border-neutral-200 bg-white p-5 text-sm text-neutral-500">
          自動取得キャストはまだありません。
        </p>
      ) : !filtered.length ? (
        <p className="rounded-xl border border-neutral-200 bg-white p-5 text-sm text-neutral-500">
          条件に合うキャスト履歴はありません。
        </p>
      ) : (
        <ul className="grid gap-3 lg:grid-cols-2">
          {filtered.map((row, index) => {
            const performerId = performerIds.get(row.actor);
            const day = row.day ?? row.starts;
            return (
              <li key={`${row.id}-${row.actor}-${row.role}-${row.day}-${row.session}-${index}`} className="rounded-xl border border-neutral-200 bg-white p-4">
                <div className="mb-1 flex flex-wrap items-center gap-2 text-xs">
                  <span className={`rounded-full px-2 py-1 font-bold ${row.kind === "actual" ? "bg-emerald-50 text-emerald-700" : "bg-blue-50 text-blue-700"}`}>
                    {row.kind === "actual" ? "前日実績" : "週間予定"}
                  </span>
                  <span className="text-neutral-400">{fmtYMD(day)}{row.session ? `（${row.session}）` : ""}</span>
                </div>
                <p className="text-sm">
                  {performerId ? <Link href={`/cast/performer/${performerId}`} className="font-bold hover:underline">{row.actor}</Link> : <strong>{row.actor || row.raw}</strong>}
                  <span className="text-neutral-500">　{row.role || row.category}</span>
                </p>
                <p className="mt-1 text-sm font-bold">{row.work}</p>
                <p className="text-xs text-neutral-500">{row.performance} ／ {row.city || "開催地未掲載"}</p>
                {row.actor && row.raw && <p className="mt-1 text-xs text-neutral-400">掲載表記：{row.raw}</p>}
                <Link href={`/cast/weekly?tab=detail&id=${row.id}`} className="mt-2 inline-block text-xs text-neutral-500 underline hover:text-neutral-900">
                  自動取得の公演詳細 →
                </Link>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
