export const categories = {
  permanent: "通常プレミアム常駐",
  limited: "期間限定",
  plus: "プレミアムBOX＋",
  happiness: "ハピネス",
  reward: "報酬・配布・その他",
  unknown: "分類確認待ち",
} as const;

export type Category = keyof typeof categories;
export type DisplayRule = "floor" | "round" | "ceil" | number[][];
export type Tsum = {
  id: string;
  name: string;
  aliases: string[];
  category: Category;
  release_date: string | null;
  available_by?: string | null;
  collection_order: number | null;
  steps: number[] | null;
  display_rule: DisplayRule | null;
  source_url: string;
  evidence: string | null;
  image_url: string | null;
  image_license: string | null;
  created_at?: string;
  updated_at?: string;
};

export type Progress = { copies: number | null; favorite: boolean; target: number | null; tickets: number };
export type Wallet = {
  coins: number | null; medals: number | null; tickets: number; daily: number; deadline: string | null;
  premium_price: number; updated_at?: string;
};
export type Play = {
  id: string; date: string; tsum_id: string | null; skill: string; seconds: number; plays: number | null;
  net: number; base: number | null; after_bonus: number | null; cost: number | null; credit: boolean;
};
export type BoxKind = "premium" | "select" | "pickup" | "plus" | "happiness" | "other";
export const boxes: Record<BoxKind, string> = {
  premium: "通常プレミアム", select: "セレクトBOX", pickup: "ピックアップ",
  plus: "プレミアムBOX＋", happiness: "ハピネス", other: "その他",
};
export type Member = { id: string; stock: number; weight: number | null };
export type Plan = {
  id: string; name: string; kind: BoxKind; currency: "coins" | "medals"; price: number;
  begins: string; ends: string; confirmed: boolean; source: string;
  target: string; goal: number; tickets: number; budget: number; excludes_max: boolean;
  model: "equal" | "weighted"; members: Member[];
};
export type Account = {
  revision: number; progress: Record<string, Progress>; wallet: Wallet; plays: Play[]; plans: Plan[];
};
export type ProgressEdit =
  | { type: "delta"; amount: 1 | -1 }
  | { type: "set"; copies: number | null }
  | { type: "max" }
  | { type: "undo"; ref: string }
  | { type: "goal"; favorite: boolean; target: number | null; tickets: number };
export type ProgressCommand = { kind: "progress"; id: string; tsum_id: string; change: ProgressEdit };
export type Command = ProgressCommand
  | { kind: "wallet"; id: string; value: Wallet; revision: number }
  | { kind: "play"; id: string; value: Play; revision: number }
  | { kind: "plan"; id: string; value: Plan; revision: number }
  | { kind: "delete_play" | "delete_plan"; id: string; item: string; revision: number }
  | { kind: "restore"; id: string; value: Account; revision: number };

export const emptyProgress: Progress = { copies: null, favorite: false, target: null, tickets: 0 };
export const emptyWallet: Wallet = { coins: null, medals: null, tickets: 0, daily: 0, deadline: null, premium_price: 30000 };
export const nf = new Intl.NumberFormat("ja-JP");
export const numberLabel = (value: number | null | undefined) => value == null ? "—" : nf.format(value);
export const jpDate = (date = new Date()) => new Intl.DateTimeFormat("sv-SE", { timeZone: "Asia/Tokyo" }).format(date);
export const daysUntil = (date: string, today = jpDate()) =>
  Math.max(0, Math.round((Date.parse(date.slice(0, 10)) - Date.parse(today)) / 86400000));

export function searchKey(value: string) {
  return value.normalize("NFKC").toLowerCase().replace(/[ァ-ヶ]/g, char =>
    String.fromCharCode(char.charCodeAt(0) - 0x60)).replace(/\s/g, "");
}

export function compareRelease(a: Tsum, b: Tsum, direction: 1 | -1) {
  if (!a.release_date || !b.release_date) {
    return Number(!a.release_date) - Number(!b.release_date) || a.name.localeCompare(b.name, "ja");
  }
  return a.release_date.localeCompare(b.release_date) * direction ||
    (a.collection_order ?? Number.MAX_SAFE_INTEGER) - (b.collection_order ?? Number.MAX_SAFE_INTEGER) ||
    a.name.localeCompare(b.name, "ja");
}

export function acceptsSkillTickets(tsum?: Pick<Tsum, "name">) {
  return tsum?.name !== "スポーティーマックス";
}

export function maxCopies(steps: Tsum["steps"]) {
  return steps === null ? null : 1 + steps.reduce((sum, step) => sum + step, 0);
}

export function skillAt(tsum: Pick<Tsum, "steps" | "display_rule">, copies: number | null) {
  if (copies === null || copies === 0) return { level: 0, percent: null, max: false, estimated: false };
  if (tsum.steps === null) return { level: 1, percent: copies === 1 ? 0 : null, max: false, estimated: false };
  let remaining = copies - 1;
  for (const [index, step] of tsum.steps.entries()) {
    if (remaining < step) {
      const rule = tsum.display_rule;
      const fraction = remaining * 100 / step;
      const percent = Array.isArray(rule) ? rule[index][remaining] : Math[rule ?? "floor"](fraction);
      return { level: index + 1, percent, max: false, estimated: rule === null && !Number.isInteger(fraction) };
    }
    remaining -= step;
  }
  return { level: tsum.steps.length + 1, percent: 100, max: true, estimated: false };
}

export function skillLabel(tsum: Pick<Tsum, "steps" | "display_rule">, copies: number | null) {
  if (copies === null) return "未入力";
  if (!copies) return "未所持";
  const { level, percent, max, estimated } = skillAt(tsum, copies);
  return max ? `SL${level} MAX` : `SL${level}${percent === null ? "" : ` ${estimated ? "約" : ""}${percent}%`}`;
}

export function skillOptions(tsum: Tsum, level: number) {
  const upto = tsum.steps?.slice(0, level - 1).reduce((sum, step) => sum + step, 1) ?? 1;
  return Array.from({ length: tsum.steps?.[level - 1] ?? 1 }, (_, i) => {
    const copies = upto + i;
    return { copies, ...skillAt(tsum, copies) };
  });
}

export function skillPercentChoices(tsum: Tsum, level: number) {
  const choices = new Map<number, { percent: number; copies: number[]; estimated: boolean; max: boolean }>();
  for (const state of skillOptions(tsum, level)) {
    if (state.percent === null) continue;
    const option = choices.get(state.percent);
    if (option) {
      option.copies.push(state.copies);
      option.estimated ||= state.estimated;
    } else {
      choices.set(state.percent, { percent: state.percent, copies: [state.copies], estimated: state.estimated, max: state.max });
    }
  }
  return Array.from(choices.values()).sort((a, b) => a.percent - b.percent);
}

export function collectionTotals(catalog: Tsum[], progress: Account["progress"], category?: Category) {
  const rows = category ? catalog.filter(tsum => tsum.category === category) : catalog;
  const result = { count: rows.length, entered: 0, maxed: 0, unknown: 0, lower: 0, upper: 0 };
  for (const tsum of rows) {
    const copies = progress[tsum.id]?.copies ?? null;
    const max = maxCopies(tsum.steps);
    if (copies !== null) result.entered++;
    if (max === null) { result.unknown++; continue; }
    if (max === copies) result.maxed++;
    if (copies === null) result.upper += max;
    else {
      result.lower += max - copies;
      result.upper += max - copies;
    }
  }
  return result;
}

export function applyProgress(tsum: Tsum, before: Progress, change: ProgressEdit): Progress {
  if (change.type === "goal") return { ...before, favorite: change.favorite, target: change.target, tickets: change.tickets };
  if (change.type === "undo") return before;
  const max = maxCopies(tsum.steps) ?? 1;
  if (change.type === "max") return { ...before, copies: max };
  if (change.type === "set") return { ...before, copies: change.copies };
  return { ...before, copies: Math.min(max, Math.max(0, (before.copies ?? 0) + change.amount)) };
}

export function playStats(rows: Play[]) {
  const total = rows.reduce((sum, row) => sum + row.net, 0);
  const seconds = rows.reduce((sum, row) => sum + row.seconds, 0);
  const counted = rows.filter(row => row.plays !== null);
  const count = counted.reduce((sum, row) => sum + (row.plays ?? 0), 0);
  const hourly = rows.map(row => row.net * 3600 / row.seconds).sort((a, b) => a - b);
  const middle = Math.floor(hourly.length / 2);
  return {
    total,
    hourly: seconds ? total * 3600 / seconds : null,
    average: count ? counted.reduce((sum, row) => sum + row.net, 0) / count : null,
    min: hourly[0] ?? null,
    max: hourly.at(-1) ?? null,
    median: hourly.length ? (hourly[middle] + hourly[Math.floor((hourly.length - 1) / 2)]) / 2 : null,
  };
}

export function csv(rows: (string | number | boolean | null)[][]) {
  return "\uFEFF" + rows.map(row => row.map(value => {
    const cell = String(value ?? "");
    return '"' + (typeof value === "string" && /^[\s]*[=+@-]/.test(cell) ? "'" : "") + cell.replaceAll('"', '""') + '"';
  }).join(",")).join("\r\n");
}
