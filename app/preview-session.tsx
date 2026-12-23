"use client";

import { useEffect, useState } from "react";

const retryKey = "gns3-ticket-desk-session-retry";

export function PreviewSession({ ready }: { ready: boolean }) {
  const [status, setStatus] = useState("Preparing browser storage…");

  useEffect(() => {
    if (ready) {
      try { sessionStorage.removeItem(retryKey); } catch { /* Storage can be blocked by an embed. */ }
      return;
    }
    const unavailable = "Open the BoxCompute preview in its own tab to enable ticket generation.";
    if (!("serviceWorker" in navigator)) {
      setStatus(unavailable);
      return;
    }
    function reloadWithSession() {
      try {
        if (sessionStorage.getItem(retryKey)) {
          setStatus(unavailable);
          return;
        }
        sessionStorage.setItem(retryKey, "1");
        location.reload();
      } catch {
        setStatus(unavailable);
      }
    }
    if (navigator.serviceWorker.controller) {
      reloadWithSession();
      return;
    }
    navigator.serviceWorker.addEventListener("controllerchange", reloadWithSession, { once: true });
    navigator.serviceWorker.register("/ticket-session.js").catch(() => setStatus(unavailable));
    return () => navigator.serviceWorker.removeEventListener("controllerchange", reloadWithSession);
  }, [ready]);

  return ready ? null : <p className="history-note" role="status">{status}</p>;
}
