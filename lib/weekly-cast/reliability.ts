export type CastFailure = "stop" | "temporary" | "individual";
export function classifyCastFailure(error: string): CastFailure {
  if (/HTTP (3\d\d|401|403|429)\b|robots\.txt/.test(error)) return "stop";
  if (/HTTP (408|5\d\d)\b|fetch failed|timeout|aborted|ECONNRESET|ETIMEDOUT|ENOTFOUND/i.test(error)) return "temporary";
  return "individual";
}
export interface CastRun {
  id: string; mode: string; started_at: string; finished_at: string | null;
  error: string | null; alert_scope: string | null;
  target_count: number | null; success_count: number;
}
export function completeCastRun(run: CastRun) {
  return !!run.finished_at && !run.error && run.target_count !== null &&
    run.target_count > 0 && Number(run.success_count) === run.target_count;
}
export function includesCastScope(run: CastRun, kind: "weekly" | "actual") {
  return [null, "both", kind].includes(run.alert_scope);
}
