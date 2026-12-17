export type Slot = { date: string; session: "昼" | "夜" | null };
export type Entry = {
  category: string;
  role: string;
  actor: string;
  raw: string;
  slots: Slot[];
};
export type CastSheet = {
  kind: "weekly" | "actual";
  starts: string;
  ends: string;
  periodRaw: string;
  work: string;
  performance: string;
  city: string;
  theater: string;
  updatedRaw: string;
  url: string;
  entries: Entry[];
};
export type CurrentSheet = Omit<CastSheet, "periodRaw" | "updatedRaw"> & {
  id: string;
  revision: number;
  period_raw: string;
  updated_raw: string;
  observed_at: string;
};

export function isoDay(value: string) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const d = new Date(value + "T00:00:00Z");
  return Number.isFinite(d.getTime()) && d.toISOString().slice(0, 10) === value;
}
export function shift(date: string, days: number) {
  const d = new Date(date + "T00:00:00Z");
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}
export function tokyoDay(now = new Date()) {
  return now.toLocaleDateString("sv-SE", { timeZone: "Asia/Tokyo" });
}
export function mondayOf(day: string) {
  const weekday = new Date(day + "T00:00:00Z").getUTCDay();
  return shift(day, -((weekday + 6) % 7));
}
export function sourceUrl(input: string) {
  const u = new URL(input);
  if (
    u.origin !== "https://www.shiki.jp" ||
    u.username ||
    u.password ||
    !u.pathname.startsWith("/cast/")
  )
    throw new Error("劇団四季のキャストページのURLを指定してください");
  u.hash = "";
  return u.href;
}

function dateLabel(raw: string) {
  const text = raw.normalize("NFKC").trim();
  if (!text.startsWith("(") || !text.endsWith(")")) return text;
  let depth = 0;
  for (let index = 0; index < text.length; index++) {
    if (text[index] === "(") depth++;
    if (text[index] === ")" && --depth === 0 && index !== text.length - 1)
      return text;
  }
  return depth === 0 ? text.slice(1, -1).trim() : text;
}

// Only consume an expression if every component is understood.
export function parseSlots(raw: string, starts: string, ends: string): Slot[] {
  const label = dateLabel(raw);
  if (!label) return [];
  const dates: string[] = [];
  for (let day = starts; day <= ends && dates.length < 7; day = shift(day, 1))
    dates.push(day);
  function parsePoint(piece: string): Slot | null {
    const match = piece
      .trim()
      .match(
        /^(?:(\d{4})[年/-])?(?:(\d{1,2})[月/-])?(\d{1,2})日?(?:\(([月火水木金土日])\))?\s*(?:([昼夜])(?:公演)?|\(([昼夜])(?:公演)?\))?$/,
      );
    if (!match) return null;
    const [, year, month, n, weekday, plainTime, parenthesizedTime] = match;
    const candidates = dates.filter(
      (day) =>
        (!year || +day.slice(0, 4) === +year) &&
        (!month || +day.slice(5, 7) === +month) &&
        +day.slice(8) === +n &&
        (!weekday ||
          "日月火水木金土"[new Date(day + "T00:00:00Z").getUTCDay()] ===
            weekday),
    );
    if (candidates.length !== 1) return null;
    return {
      date: candidates[0],
      session: (plainTime || parenthesizedTime || null) as Slot["session"],
    };
  }
  const slots = new Map<string, Slot>();
  for (const piece of label.split(/[、,・\n]/u)) {
    const [first, last, ...rest] = piece.split(/[~〜]/u);
    const start = parsePoint(first);
    if (!start || rest.length) return [];
    if (last === undefined) {
      slots.set(start.date + (start.session ?? ""), start);
      continue;
    }
    const end = parsePoint(last);
    if (!end || start.session || end.session || end.date < start.date)
      return [];
    for (const date of dates.filter(
      (date) => date >= start.date && date <= end.date,
    )) {
      slots.set(date, { date, session: null });
    }
  }
  return [...slots.entries()]
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([, slot]) => slot);
}

function value(
  obj: Record<string, unknown>,
  key: string,
  required = true,
  max = 400,
) {
  const v = obj[key] ?? "";
  if (typeof v !== "string" || v.length > max || (required && !v.trim()))
    throw new Error("項目を確認してください（" + key + "）");
  return v.trim();
}
export function normalizeSheet(input: unknown): CastSheet {
  if (!input || typeof input !== "object" || Array.isArray(input))
    throw new Error("公演データの形式が不正です");
  const s = input as Record<string, unknown>;
  const kind = s.kind;
  const starts = value(s, "starts"),
    ends = value(s, "ends");
  if (
    !isoDay(starts) ||
    !isoDay(ends) ||
    !["weekly", "actual"].includes(String(kind)) ||
    (kind === "weekly"
      ? mondayOf(starts) !== starts || ends !== shift(starts, 6)
      : starts !== ends)
  )
    throw new Error(
      "週間は月〜日、前日実績は掲載された公演日を指定してください",
    );
  if (!Array.isArray(s.entries) || !s.entries.length || s.entries.length > 800)
    throw new Error("配役明細が空、または上限を超えています");
  const entries = s.entries.map((row): Entry => {
    if (!row || typeof row !== "object")
      throw new Error("配役行の形式が不正です");
    value(row, "raw", false);
    const raw = (row.raw ?? "") as string;
    const label = dateLabel(raw);
    const role = value(row, "role", false);
    const pending = kind === "weekly" && role !== "" &&
      /^未定(?:\s*[（(][\s\S]*[）)])?$/u.test(raw.trim());
    return {
      category: value(row, "category"),
      role,
      actor: value(row, "actor", !pending),
      raw,
      slots:
        kind === "actual" && /^(?:[昼夜](?:公演)?)?$/.test(label)
          ? [
              {
                date: starts,
                session: (label[0] || null) as Slot["session"],
              },
            ]
          : parseSlots(pending ? raw.trim().replace(/^未定\s*/u, "") : raw, starts, ends),
    };
  });
  if (new Set(entries.map((e) => JSON.stringify(e))).size !== entries.length)
    throw new Error(
      "同じ配役行が複数あります。枠番号がある場合は役名に含めてください",
    );
  return {
    kind: kind as CastSheet["kind"],
    starts,
    ends,
    periodRaw: value(s, "periodRaw"),
    work: value(s, "work"),
    performance: value(s, "performance"),
    city: value(s, "city", false),
    theater: value(s, "theater", false),
    updatedRaw: value(s, "updatedRaw", false),
    url: sourceUrl(value(s, "url")),
    entries,
  };
}
export function changeLabels(before: Entry[], after: Entry[]) {
  const wasPending = before.some((x) => !x.actor);
  const isPending = after.some((x) => !x.actor);
  const labels = [];
  if (wasPending && !isPending && after.length) labels.push("配役確定");
  if (!wasPending && isPending) labels.push("配役未定");
  const oldNames = new Set(before.map((x) => x.actor).filter(Boolean)),
    newNames = new Set(after.map((x) => x.actor).filter(Boolean));
  const removed = [...oldNames].some((x) => !newNames.has(x)),
    added = [...newNames].some((x) => !oldNames.has(x));
  const onlyResolution = wasPending && !isPending && !oldNames.size;
  const onlyPending = !wasPending && isPending && !newNames.size;
  if (added && removed) labels.push("キャスト交代");
  else if (added && !onlyResolution) labels.push("キャスト追加");
  else if (removed && !onlyPending) labels.push("キャスト削除");
  const shared = new Set([...oldNames].filter(actor=>newNames.has(actor)));
  if(wasPending && isPending) shared.add("");
  for (const actor of shared) {
    const schedule = (rows: Entry[]) =>
      rows.filter((x) => x.actor === actor).flatMap((x) => x.slots);
    const a = schedule(before),
      b = schedule(after);
    const unique = (v: string[]) => [...new Set(v)].sort().join(",");
    if (unique(a.map((x) => x.date)) !== unique(b.map((x) => x.date)))
      labels.push("出演日変更");
    const times = (slots: Slot[]) => unique(slots.map((x) => x.session ?? ""));
    const commonDates = [...new Set(a.map((x) => x.date))].filter((d) =>
      b.some((x) => x.date === d),
    );
    if (
      times(a) !== times(b) ||
      commonDates.some(
        (d) =>
          times(a.filter((x) => x.date === d)) !==
          times(b.filter((x) => x.date === d)),
      )
    )
      labels.push("時間帯変更");
  }
  return [...new Set(labels.length ? labels : ["出演表記変更"])].join("・");
}

/** Known dates and unknown performers are independent facts. Never promote a
 * dated pending row to a confirmed performer, or infer unspecified sessions. */
export function castForDate(entries: Entry[], date: string, session = "") {
  const onDate = (e: Entry) => e.slots.some(s => s.date === date && (!session || s.session === session));
  return {
    confirmed: entries.filter(e => !!e.actor && onDate(e)),
    pending: entries.filter(e => !e.actor && onDate(e)),
    uncertain: entries.filter(e => !e.slots.length ||
      (!!session && e.slots.some(s => s.date === date && !s.session))),
  };
}
