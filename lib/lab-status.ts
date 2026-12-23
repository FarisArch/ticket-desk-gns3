export type RunStatus = "starting" | "running" | "waiting" | "completed" | "failed" | "stopped" | "unreadable";

export function isPending(status: RunStatus | null | undefined) {
  return status === "starting" || status === "running" || status === "waiting";
}

export function canResumeLab(status: RunStatus | null | undefined, runId: string | null, conversationId: string | null) {
  return (status === "failed" || status === "stopped" || status === "unreadable") && Boolean(runId && conversationId && !conversationId.startsWith("openbot:"));
}

export type LabDetails = {
  projectId: string;
  projectName: string;
  access: string;
  readinessCheck: string;
  devices: { name: string; interfaces: string }[];
  links: { source: string; destination: string }[];
};

export type CleanupStatus = RunStatus | "closed" | "deleted" | "needs_confirmation";

export function cleanupPending(status: CleanupStatus | null | undefined) {
  return status === "starting" || status === "running" || status === "waiting";
}

export function cleanupRetryable(status: CleanupStatus | null | undefined) {
  return !status || status === "needs_confirmation" || status === "failed" || status === "stopped" || status === "unreadable";
}
