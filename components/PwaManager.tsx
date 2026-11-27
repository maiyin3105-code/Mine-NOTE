"use client";
import { useEffect, useState } from "react";
import { RefreshCw, WifiOff, X } from "lucide-react";
import { db } from "@/lib/db";

let updateAccepted = false;

/** Registers the service worker, offers updates, keeps documents/notebooks available offline. */
export default function PwaManager() {
  const [waiting, setWaiting] = useState<ServiceWorker | null>(null);
  const [offline, setOffline] = useState(false);
  const [hideOffline, setHideOffline] = useState(false);

  useEffect(() => {
    const on = () => { setOffline(!navigator.onLine); setHideOffline(false); };
    on();
    window.addEventListener("online", on);
    window.addEventListener("offline", on);
    return () => { window.removeEventListener("online", on); window.removeEventListener("offline", on); };
  }, []);

  useEffect(() => {
    if (!("serviceWorker" in navigator) || process.env.NODE_ENV !== "production") return;
    let reg: ServiceWorkerRegistration | undefined;
    let reloading = false;
    const track = (r: ServiceWorkerRegistration) => {
      if (r.waiting && navigator.serviceWorker.controller) setWaiting(r.waiting);
      r.addEventListener("updatefound", () => {
        const sw = r.installing;
        sw?.addEventListener("statechange", () => {
          if (sw.state === "installed" && navigator.serviceWorker.controller) setWaiting(sw);
        });
      });
    };
    navigator.serviceWorker.register("/sw.js", { scope: "/", updateViaCache: "none" }).then((r) => { reg = r; track(r); warm(); }).catch(() => {});
    // Reload only when the user accepted an update (not when the very first worker takes control).
    const onCtrl = () => { if (updateAccepted && !reloading) { reloading = true; location.reload(); } };
    navigator.serviceWorker.addEventListener("controllerchange", onCtrl);
    // Check for a new version whenever the app comes back to the foreground.
    const onVis = () => { if (document.visibilityState === "visible") reg?.update().catch(() => {}); };
    document.addEventListener("visibilitychange", onVis);
    const iv = window.setInterval(() => reg?.update().catch(() => {}), 60 * 60 * 1000);
    return () => {
      navigator.serviceWorker.removeEventListener("controllerchange", onCtrl);
      document.removeEventListener("visibilitychange", onVis);
      window.clearInterval(iv);
    };
  }, []);

  return (
    <>
      {waiting && (
        <div className="pwa-banner no-print" role="status">
          <RefreshCw size={18} />
          <span className="grow">Đã có phiên bản mới của MINE NOTE.</span>
          <button className="btn small primary" onClick={() => { updateAccepted = true; waiting.postMessage({ type: "SKIP_WAITING" }); }}>Cập nhật</button>
          <button className="btn icon small ghost" onClick={() => setWaiting(null)} aria-label="Để sau"><X size={16} /></button>
        </div>
      )}
      {offline && !hideOffline && (
        <div className="pwa-banner offline no-print" role="status">
          <WifiOff size={18} />
          <span className="grow">Đang ngoại tuyến. Tài liệu, sổ tay và luyện tập vẫn dùng được; AI cần có mạng.</span>
          <button className="btn icon small ghost" onClick={() => setHideOffline(true)} aria-label="Ẩn"><X size={16} /></button>
        </div>
      )}
    </>
  );
}

/** Asks the service worker to cache the page of every document and notebook (cheap HTML shells). */
export async function warm() {
  if (!navigator.onLine || !("serviceWorker" in navigator)) return;
  if (!navigator.serviceWorker.controller) {
    // first install: wait until the new worker controls the page, then try once more
    navigator.serviceWorker.addEventListener("controllerchange", () => setTimeout(warm, 2000), { once: true });
    return;
  }
  const [docs, books, res] = await Promise.all([db.documents.toArray(), db.notebooks.toArray(), db.resources.toArray()]);
  const urls = [...docs.map((d) => `/documents/${d.id}`), ...books.map((b) => `/books/${b.id}`), ...res.map((r) => `/library/${r.id}`)];
  navigator.serviceWorker.controller.postMessage({ type: "WARM", urls });
}
