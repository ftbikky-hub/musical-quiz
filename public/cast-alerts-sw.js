/* global self, clients, indexedDB */
const CAST_WORKER_VERSION = "2026-12-20.1";
async function pendingReceipt(action, value) {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open("cast-push-receipts", 1);
    request.onupgradeneeded = () => request.result.createObjectStore("pending", {keyPath:"id"});
    request.onerror = () => reject(request.error);
    request.onsuccess = () => {
      const db = request.result;
      const tx = db.transaction("pending", action === "list" ? "readonly" : "readwrite");
      const store = tx.objectStore("pending");
      let rows;
      if (action === "put") store.put(value);
      if (action === "delete") store.delete(value);
      if (action === "list") { const all = store.getAll(); all.onsuccess = () => {rows = all.result;}; }
      tx.oncomplete = () => {db.close(); resolve(rows);};
      tx.onerror = () => {db.close(); reject(tx.error);};
    };
  });
}
async function transmit(row) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 5000);
  try {
    const response = await fetch("/cast/weekly/push/receipt", {
      method:"POST",headers:{"Content-Type":"application/json"},
      body:JSON.stringify(row.body),cache:"no-store",signal:controller.signal,
    });
    return response.ok;
  } catch { return false; } finally { clearTimeout(timer); }
}
async function receipt(payload, stage, error) {
  if (!payload.receipt) return;
  const row = {id:payload.receipt.alertId+":"+payload.receipt.subscriptionId+":"+stage,
    createdAt:Date.now(),body:{receipt:payload.receipt,stage,error}};
  // Display is completed before attempting any network acknowledgement.
  if (await transmit(row)) return;
  try { await pendingReceipt("put", row); } catch { /* Storage can be unavailable. */ }
}
async function flushReceipts() {
  try {
    const rows = await pendingReceipt("list");
    for (const row of rows.slice(0, 50)) {
      if (Date.now()-row.createdAt > 7*86400000 || await transmit(row)) await pendingReceipt("delete", row.id);
      else break; // one bounded attempt; no retry loop on rejection or network outage
    }
  } catch { /* A failed diagnostic must not prevent a visible notification. */ }
}
async function reportTest(payload, stage) {
  if (!payload.testId || !/^[a-f0-9-]{36}$/.test(payload.testId)) return;
  try {
    const windows = await clients.matchAll({type:"window",includeUncontrolled:true});
    windows.forEach(w => w.postMessage({type:"CAST_PUSH_TEST",testId:payload.testId,stage}));
  } catch { /* The app can be closed. Production receipts use the server endpoint. */ }
}
self.addEventListener("install",event=>event.waitUntil(self.skipWaiting()));
self.addEventListener("activate",event=>event.waitUntil(clients.claim()));
self.addEventListener("message", event => {
  if (event.data?.type === "CAST_PUSH_VERSION") event.ports?.[0]?.postMessage({version:CAST_WORKER_VERSION});
  if (event.data?.type === "FLUSH_CAST_RECEIPTS") event.waitUntil(flushReceipts());
});
self.addEventListener("push", event => {
  event.waitUntil((async()=>{
    let payload;
    try {payload=event.data?.json()??{}} catch {payload={}}
    const id=typeof payload.id==="string" && /^[a-f0-9-]{36}$/.test(payload.id)?payload.id:"";
    let stage="displayed", errorName;
    try {
      await self.registration.showNotification(payload.title || "キャスト変更通知", {
        body:payload.body || "変更内容を確認できます。",
        tag:id || payload.testId || "cast-alert-test",renotify:false,data:{id},
      });
    } catch (error) { stage="failed"; errorName=error?.name; }
    await reportTest(payload,stage);
    await Promise.all([receipt(payload,"received"),receipt(payload,stage,errorName)]);
  })());
});
self.addEventListener("notificationclick", event => {
  event.notification.close();
  const id=event.notification.data?.id;
  const path="/cast/weekly?tab=alerts"+(id?"&notice="+encodeURIComponent(id):"");
  event.waitUntil((async()=>{
    const windows=await clients.matchAll({type:"window",includeUncontrolled:true});
    const tab=windows.find(w=>new URL(w.url).pathname==="/cast/weekly");
    if(tab && await tab.navigate(path))await tab.focus();
    else await clients.openWindow(path);
  })());
});
