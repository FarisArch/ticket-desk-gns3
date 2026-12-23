"use client";

import { useEffect, useState } from "react";
import { isPending, type RunStatus } from "../lib/lab-status";

export function RunProgress({ ticket, kind, initial, provider = "BoxCompute" }: {
  ticket: number;
  kind: "lab" | "assessment" | "cleanup";
  initial: RunStatus;
  provider?: string;
}) {
  const [status, setStatus] = useState(initial);
  const [interrupted, setInterrupted] = useState(false);

  useEffect(() => {
    let timer: ReturnType<typeof setTimeout>;
    const controller = new AbortController();
    async function poll() {
      try {
        if (document.visibilityState === "visible") {
          const response = await fetch(`/api/tickets?ticket=${ticket}&progress=${kind}`, {
            cache: "no-store", signal: controller.signal,
          });
          if (!response.ok) throw new Error("Progress unavailable");
          const result = await response.json() as { status: RunStatus | null };
          if (!isPending(result.status)) {
            window.location.reload();
            return;
          }
          if (result.status) setStatus(result.status);
          setInterrupted(false);
        }
      } catch {
        if (!controller.signal.aborted) setInterrupted(true);
      }
      if (!controller.signal.aborted) timer = setTimeout(poll, 5000);
    }
    timer = setTimeout(poll, 2500);
    return () => { controller.abort(); clearTimeout(timer); };
  }, [ticket, kind]);

  const label = kind === "lab" ? "Lab setup" : kind === "cleanup" ? "Lab cleanup" : "Answer validation";
  const message = status === "waiting" ? "The agent needs a reply or approval in " + provider + "."
    : status === "starting" ? "Waiting for " + provider + " to accept the run."
    : kind === "lab" ? "The agent is preparing and verifying the lab."
      : kind === "cleanup" ? "The agent is stopping the nodes and verifying that the project is closed." : "The agent is checking your answer.";
  return <div className="run-progress">
    <p role="status" aria-live="polite">{message}{interrupted ? " Reconnecting…" : ""}</p>
    {status !== "waiting" && <progress aria-label={label} />}
  </div>;
}
