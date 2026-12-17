/* global self, clients */
async function receipt(payload, stage, error) {
  if(!payload.receipt)return;
  try {
    await fetch("/cast/weekly/push/receipt",{
      method:"POST",headers:{"Content-Type":"application/json"},
      body:JSON.stringify({receipt:payload.receipt,stage,error}),cache:"no-store",
    });
  }catch { /* No network retry loop, and acknowledgments never block display. */ }
}
self.addEventListener("install",event=>event.waitUntil(self.skipWaiting()));
self.addEventListener("activate",event=>event.waitUntil(clients.claim()));
self.addEventListener("push", (event) => {
  event.waitUntil((async()=>{
    let payload;
    try {payload=event.data?.json()??{}} catch {payload={}}
    const id=typeof payload.id==="string" && /^[a-f0-9-]{36}$/.test(payload.id)?payload.id:"";
    const received=receipt(payload,"received");
    try {
      await self.registration.showNotification(payload.title || "キャスト変更通知",{
        body:payload.body || "変更内容を確認できます。",
        tag:id || "cast-alert-test",renotify:false,data:{id},
      });
      await Promise.all([received,receipt(payload,"displayed")]);
    }catch(error) {
      await Promise.all([received,receipt(payload,"failed",error?.name)]);
    }
  })());
});
self.addEventListener("notificationclick", (event) => {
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
