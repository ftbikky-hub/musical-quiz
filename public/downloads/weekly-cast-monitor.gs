/**
 * GitHub Actionsとは独立した取得監視。公式サイトへのアクセスは行わない。
 * Script PropertiesにCAST_MONITOR_SECRETを設定し、
 * setupCastAcquisitionMonitorを一度実行する。管理用DBキーは不要。
 */
var CAST_MONITOR_URL = 'https://musical-quiz-delta.vercel.app/cast/weekly/health';
var CAST_MONITOR_HANDLER = 'checkCastAcquisition';
var CAST_MONITOR_NOTIFIED = 'CAST_MONITOR_NOTIFIED';
function castMonitorConfig_() {
  var props = PropertiesService.getUserProperties();
  var secret = PropertiesService.getScriptProperties().getProperty('CAST_MONITOR_SECRET');
  var recipient = Session.getEffectiveUser().getEmail();
  if (!secret || !/^[A-Za-z0-9_-]{32,256}$/.test(secret)) throw new Error('専用のCAST_MONITOR_SECRETを設定してください。DBの管理用キーは使いません。');
  if (!recipient) throw new Error('所有者のGoogleアカウントで実行してください。');
  return { props: props, secret: secret, recipient: recipient };
}
function castMonitorRead_(config) {
  var response = UrlFetchApp.fetch(CAST_MONITOR_URL, {
    headers: { Authorization: 'Bearer ' + config.secret },
    muteHttpExceptions: true, followRedirects: false
  });
  if (response.getResponseCode() !== 200) throw new Error('監視先 HTTP ' + response.getResponseCode());
  var data = JSON.parse(response.getContentText());
  if (data.version !== 1 || !Array.isArray(data.issues) || data.issues.length>50 ||
      !Number.isFinite(Date.parse(data.checkedAt)) ||
      Math.abs(Date.now()-Date.parse(data.checkedAt))>5*60*1000 ||
      data.issues.some(function(i) { return typeof i.key!=='string' || !/^(weekly-stale|runner-stale|source-blocked|actual-missing:\d{4}-\d{2}-\d{2})$/.test(i.key) || typeof i.message!=='string' || i.message.length>1000; }))
    throw new Error('監視応答を検証できません');
  return data.issues;
}
function setupCastAcquisitionMonitor() {
  var config = castMonitorConfig_();
  castMonitorRead_(config); // 接続・認証が成功するまでトリガーを作らない
  var created = ScriptApp.newTrigger(CAST_MONITOR_HANDLER).timeBased().everyMinutes(15).create();
  ScriptApp.getProjectTriggers().forEach(function(t) {
    if (t.getHandlerFunction()===CAST_MONITOR_HANDLER && t.getUniqueId()!==created.getUniqueId()) ScriptApp.deleteTrigger(t);
  });
  console.log('取得監視の設定完了。GitHub Actionsと独立して15分ごとを目安に確認します。');
}
function stopCastAcquisitionMonitor() {
  ScriptApp.getProjectTriggers().forEach(function(t) { if(t.getHandlerFunction()===CAST_MONITOR_HANDLER) ScriptApp.deleteTrigger(t); });
  console.log('取得監視を停止しました。キャスト取得と他のトリガーは変更していません。');
}
function checkCastAcquisition() {
  var lock = LockService.getUserLock();
  if (!lock.tryLock(1000)) return;
  try {
    var config = castMonitorConfig_(), issues;
    try { issues = castMonitorRead_(config); }
    catch (_) { issues = [{ key: 'monitor-unreachable', message: '取得監視先へ接続できません。Vercel・DB・監視専用コードの設定を確認してください。取得の正常性は未確認です。' }]; }
    var previous;
    try { previous = JSON.parse(config.props.getProperty(CAST_MONITOR_NOTIFIED)||'[]'); }
    catch (_) { previous = []; }
    if (!Array.isArray(previous)) previous = [];
    var unseen = issues.filter(function(i) { return previous.indexOf(i.key)<0; });
    if (unseen.length) {
      if (MailApp.getRemainingDailyQuota()<1) throw new Error('メール送信枠がありません。次回再試行します。');
      MailApp.sendEmail({
        to: config.recipient, name: 'THEATRE NOTES',
        subject: '[THEATRE NOTES] キャスト取得の確認が必要です',
        body: unseen.map(function(i) { return '・'+i.message; }).join('\n') +
          '\n\n取得管理：https://musical-quiz-delta.vercel.app/cast/weekly?tab=admin\n' +
          'この監視は公式サイトを再取得せず、取得記録のみを確認します。'
      });
    }
    // 送信失敗時はここへ到達しない。復旧した問題だけ通知済み状態を解除する。
    // 監視先不通中は元の問題を復旧扱いにしない。
    var keys = issues.map(function(i) { return i.key; });
    if (keys.indexOf('monitor-unreachable')>=0) keys = Array.from(new Set(previous.concat(keys)));
    config.props.setProperty(CAST_MONITOR_NOTIFIED,JSON.stringify(keys));
  } finally { lock.releaseLock(); }
}
