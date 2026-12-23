import { env } from "cloudflare:workers";
import { z } from "zod";
import { bridgeConfigured, bridgeFetch } from "./bridge";

// New-thread handoff: Ticket Desk cannot open OpenBot threads with its
// automation token, so the Scratch agent routes each request into a fresh
// thread itself. The router replies with a small receipt naming the thread,
// and the thread writes its final report JSON to a shared inbox file that
// Ticket Desk reads back. Disabled unless TICKET_DESK_THREAD_HANDOFF=1.

const requestIdPattern = /^[0-9a-f]{8}-[0-9a-f-]{27,36}$/i;

export function threadHandoffEnabled() {
  return env.TICKET_DESK_THREAD_HANDOFF === "1" && Boolean(threadInboxHostDir()) && bridgeConfigured();
}

export function threadInboxHostDir() {
  return env.TICKET_DESK_THREAD_INBOX_HOST_DIR || env.TICKET_DESK_THREAD_INBOX_DIR || "";
}

const receiptSchema = z.object({
  ticketDeskThreadStarted: z.literal(true),
  ticketDeskRequestId: z.string().min(1).max(80),
  threadId: z.string().regex(/^[A-Za-z0-9_-]{4,80}$/),
});
export type ThreadReceipt = z.infer<typeof receiptSchema>;

export function parseThreadReceipt(answer: string | null | undefined): ThreadReceipt | null {
  if (!answer || answer.length > 8192) return null;
  const trimmed = answer.trim().replace(/^```(?:json)?\s*([\s\S]*?)\s*```$/i, "$1");
  try {
    const result = receiptSchema.safeParse(JSON.parse(trimmed));
    return result.success ? result.data : null;
  } catch {
    return null;
  }
}

export async function readThreadReport(requestId: string | null | undefined): Promise<string | null> {
  if (!threadHandoffEnabled() || !requestId || !requestIdPattern.test(requestId)) return null;
  try {
    const response = await bridgeFetch("/inbox/" + requestId + ".json", { timeoutMs: 5_000 });
    if (!response.ok) return null;
    const text = await response.text();
    return text.length > 0 && text.length <= 64000 ? text : null;
  } catch {
    return null;
  }
}
