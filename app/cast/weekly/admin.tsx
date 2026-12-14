import type { SupabaseClient } from "@supabase/supabase-js";
import { fetchCast, importCast, toggleSchedule } from "./actions";
import { Pages, stamp } from "./view";
import { CastRunStatus, castRunStatus } from "./run-status";
import styles from "./weekly.module.css";
export async function Admin({
  db,
  page,
}: {
  db: SupabaseClient;
  page: number;
}) {
  const offset = (page - 1) * 20;
  const [runs, config, ok, status] = await Promise.all([
    db
      .from("wc_run_summary")
      .select("*")
      .order("started_at", { ascending: false })
      .range(offset, offset + 20),
    db.from("wc_settings").select("enabled").single(),
    db
      .from("wc_run_summary")
      .select("finished_at")
      .in("mode", ["manual", "scheduled"])
      .is("error", null)
      .not("finished_at", "is", null)
      .gt("success_count", 0)
      .order("finished_at", { ascending: false })
      .limit(1),
    castRunStatus(db),
  ]);
  if (runs.error || config.error || ok.error)
    throw new Error("取得履歴を読み込めません");
  const failures = runs.data.length
    ? await db
        .from("wc_observations")
        .select("run_id,url,error")
        .in(
          "run_id",
          runs.data.map((r) => r.id),
        )
        .not("error", "is", null)
    : null;
  if (failures?.error) throw new Error("公演別エラーを読み込めません");
  const reviewed = process.env.SHIKI_CAST_SOURCE_REVIEWED === "true";
  return (
    <>
      <section className={styles.card}>
        <h2>取得設定</h2>
        <p>
          <CastRunStatus status={status} />
          <br />
          最終全件成功 {stamp(ok.data[0]?.finished_at)}（日本時間）
        </p>
        <p>週間予定は偶数時17分、前日実績は12時以降の初回に取得（日本時間）。未実行・失敗の枠は30分ごとに確認します。週間の取得は1枠2回まで。前日実績は未保存の場合、最初の予備起動、その後は2時間以上空けて同日中に再確認します。</p>
        <p>自動取得　{reviewed && config.data.enabled ? "有効" : "無効"}</p>
        {!reviewed && (
          <p>
            公式サイトの利用条件と掲載形式の確認待ちです。確認済みの公演をファイルから取り込めます。
          </p>
        )}
        <div className={styles.bar}>
          <form action={fetchCast}>
            <button disabled={!reviewed}>公式サイトから手動取得</button>
          </form>
          <form action={toggleSchedule}>
            <input
              type="hidden"
              name="enable"
              value={config.data.enabled ? "off" : "on"}
            />
            <button disabled={!reviewed && !config.data.enabled}>
              {config.data.enabled ? "自動取得を停止" : "自動取得を有効にする"}
            </button>
          </form>
        </div>
      </section>
      <section className={styles.card}>
        <h2>公演ファイルの取り込み</h2>
        <p>
          保存した公式 HTML または1公演分の JSON を取り込めます。前日キャストの
          HTML
          は掲載された全公演を取り込みます。抜けている配役は削除として履歴に記録されます。
        </p>
        <a href="/cast/weekly/template" download>
          入力用 JSON ひな形をダウンロード
        </a>
        <form action={importCast} className={styles.stack}>
          <label>
            公演 HTML または JSON
            <input
              name="sheet"
              type="file"
              accept=".html,.htm,.json,text/html,application/json"
              required
            />
          </label>
          <label>
            公式ページの URL（HTML に保存元の記録がない場合）
            <input name="source" type="url" maxLength={400} />
          </label>
          <label>
            <input type="checkbox" name="complete" required />{" "}
            期間・公演・全配役を公式掲載と照合しました
          </label>
          <button>取り込む</button>
        </form>
      </section>
      <section className={styles.card}>
        <h2>取得異常の監視</h2>
        <p>アクセス拒否・レート制限を受けた場合は自動取得を停止します。公式の利用条件と接続状況を手動で確認してから再開してください。</p>
        <p>最終全件成功から3時間の経過、定期取得の停滞、前日実績の未保存を監視できます。GitHub Actionsとは別の設定が必要です。取得を有効にしただけでは監視メールは始まりません。</p>
        <p><a href="/downloads/weekly-cast-monitor.gs" download>独立監視用コード</a> ／ <a href="/downloads/weekly-cast-monitor-appsscript.json" download>監視用設定ファイル</a></p>
        <p>所有者の非公開Apps Scriptに設定します。専用の監視コードを使い、DBの管理用キーは入力しません。設定後は同じ異常の重複通知を抑え、メール送信失敗時は次回に再試行します。</p>
      </section>
      <h2>実行履歴</h2>
      {!runs.data.length && <p>実行履歴はまだありません。</p>}
      <ul className={styles.results}>
        {runs.data.slice(0, 20).map((r) => (
          <li key={r.id}>
            <strong>{stamp(r.started_at)}</strong>　
            {r.mode === "import"
              ? "手動取り込み"
              : r.mode === "scheduled"
                ? "自動取得"
                : "手動取得"}
            　{!r.finished_at ? "実行中" : r.error ? "エラー" : "正常"}
            <p>
              対象 {r.target_count ?? "未確定"} ／ 成功 {r.success_count} ／
              失敗・未取得 {r.failed_count} 公演
            </p>
            <p>
              初回登録 {r.added} 配役 ／ 変更 {r.changed} 役・区分
            </p>
            {r.error && <p>{r.error}</p>}
            {failures?.data
              ?.filter((x) => x.run_id === r.id)
              .map((x, i) => (
                <p key={i}>
                  {x.url}　{x.error}
                </p>
              ))}
          </li>
        ))}
      </ul>
      <Pages page={page} q={{ tab: "admin" }} more={runs.data.length > 20} />
    </>
  );
}
