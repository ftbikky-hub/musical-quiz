/* global self, clients */
self.addEventListener("push", (event) => {
  const payload = event.data?.json() ?? {};
  const id = typeof payload.id === "string" && /^[a-f0-9-]{36}$/.test(payload.id) ? payload.id : "";
  event.waitUntil(self.registration.showNotification(payload.title || "キャスト変更通知", {
    body: payload.body || "変更内容を確認できます。",
    tag: id || "cast-alert-test",
    data: { id },
  }));
});

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const id = event.notification.data?.id;
  const path = "/cast/weekly?tab=alerts" + (id ? "&notice=" + encodeURIComponent(id) : "");
  event.waitUntil((async () => {
    const windows = await clients.matchAll({ type: "window", includeUncontrolled: true });
    const tab = windows.find((window) => new URL(window.url).pathname === "/cast/weekly");
    if (tab && (await tab.navigate(path))) await tab.focus();
    else await clients.openWindow(path);
  })());
});
