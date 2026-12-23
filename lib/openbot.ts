import { env } from "cloudflare:workers";
import { z } from "zod";
import { and, eq, isNull } from "drizzle-orm";
import { getDb } from "../db";
import { openBotClaims } from "../db/schema";
import { isPending } from "./lab-status";
import type { Mode } from "./modes";

const id = z.string().min(1).max(150).regex(/^[a-zA-Z0-9_-]+$/);
const delivery = z.object({ id, status: z.string(), answer: z.string().nullish(), turnId: z.string().nullish() });
const approvals = z.object({ approvals: z.array(z.object({ turnId: z.string().nullish() })) });

class OpenBotHttpError extends Error {
  constructor(readonly status: number) {
    super("OpenBot returned HTTP " + status);
  }
}
const receipt = z.object({ deliveries: z.array(z.object({ id, status: z.string() })).length(1) });

export function openBotAgent(mode: Mode) {
  const agent = mode === "scratch" ? env.OPENBOT_SCRATCH_AGENT_ID : env.OPENBOT_BRANCH_AGENT_ID;
  if (mode === "branch" && agent === env.OPENBOT_SCRATCH_AGENT_ID) return null;
  return env.TICKET_DESK_VPS === "1" && agent && id.safeParse(agent).success ? agent : null;
}

export function openBotConversation(mode: Mode) {
  const agent = openBotAgent(mode);
  return agent ? "openbot:" + agent : null;
}

export function isOpenBotReference(reference: string | null | undefined) {
  return reference?.startsWith("openbot:") ?? false;
}

async function automationFiles() {
  const { readFile } = await import("node:fs/promises");
  const directory = env.OPENBOT_AUTOMATION_DIR || "/run/openbot-automation";
  const [urlText, tokenText] = await Promise.all([
    readFile(directory + "/url", "utf8"),
    readFile(directory + "/token", "utf8"),
  ]);
  const url = new URL(urlText.trim());
  const token = tokenText.trim();
  if (url.protocol !== "http:" || url.hostname !== "127.0.0.1" || !url.port ||
      url.username || url.password || url.pathname !== "/" || url.search || url.hash || !token) {
    throw new Error("Invalid OpenBot automation configuration");
  }
  return { origin: url.origin, token };
}

async function callOpenBot(path: string, body?: { text: string; clientMessageId: string }) {
  const encoded = body ? JSON.stringify(body) : undefined;
  if (encoded && new TextEncoder().encode(encoded).byteLength > 32 * 1024) {
    throw new Error("OpenBot message exceeds the local automation API limit");
  }
  for (let attempt = 0; attempt < 2; attempt++) {
    const { origin, token } = await automationFiles();
    const response = await fetch(origin + path, {
      method: body ? "POST" : "GET",
      headers: { Authorization: "Bearer " + token, Accept: "application/json",
        ...(body ? { "Content-Type": "application/json" } : {}) },
      body: encoded,
      cache: "no-store",
      redirect: "manual",
      signal: AbortSignal.timeout(12_000),
    });
    if (response.status === 401 && attempt === 0) continue;
    if (!response.ok) throw new OpenBotHttpError(response.status);
    return response.json() as Promise<unknown>;
  }
  throw new Error("OpenBot rejected its automation token");
}

function normalize(agent: string, result: z.infer<typeof delivery>) {
  const status = {
    queued: "running", starting: "running", running: "running", waiting: "waiting", completed: "completed",
    failed: "failed", interrupted: "stopped", cancelled: "stopped",
  } as const;
  if (!Object.hasOwn(status, result.status)) throw new Error("Unknown OpenBot delivery status");
  return { id: `openbot:${agent}:${result.id}`, status: status[result.status as keyof typeof status],
    conversationId: "openbot:" + agent, answer: result.answer ?? null, url: undefined };
}

function authorizedAgent(agent: string) {
  if (!id.safeParse(agent).success || ![openBotAgent("scratch"), openBotAgent("branch")].includes(agent)) {
    throw new Error("OpenBot agent is not configured for Ticket Desk");
  }
  return agent;
}

export async function sendOpenBot(conversation: string, requestId: string, prompt: string) {
  const agent = authorizedAgent(conversation.slice("openbot:".length));
  const db = getDb();
  const claimOwner = and(eq(openBotClaims.agent, agent), eq(openBotClaims.requestId, requestId));
  const claimRun = () => db.insert(openBotClaims).values({ agent, requestId, createdAt: Date.now() }).onConflictDoNothing();
  await claimRun();
  let [claim] = await db.select().from(openBotClaims).where(claimOwner);
  if (!claim) {
    const [other] = await db.select().from(openBotClaims).where(eq(openBotClaims.agent, agent));
    if (other?.deliveryId) {
      const current = await readOpenBot(`openbot:${agent}:${other.deliveryId}`);
      if (!isPending(current.status)) {
        await claimRun();
        [claim] = await db.select().from(openBotClaims).where(claimOwner);
      }
    }
  }
  if (!claim) throw new Error("Another Ticket Desk request is still using this OpenBot agent");
  if (claim.deliveryId) return readOpenBot(`openbot:${agent}:${claim.deliveryId}`);
  // OpenBot only deduplicates client IDs for 24 hours. Do not replay a stale, ambiguous launch.
  if (Date.now() - claim.createdAt >= 23 * 60 * 60 * 1000) {
    throw new Error("Check the original request in OpenBot before retrying");
  }
  let accepted;
  try {
    [accepted] = receipt.parse(await callOpenBot(`/v1/agents/${agent}/messages`, {
      text: prompt, clientMessageId: "gns3-ticket-desk-" + requestId,
    })).deliveries;
  } catch (error) {
    // An ambiguous transport failure keeps the claim so another ticket cannot enter the queue.
    if (error instanceof OpenBotHttpError && [400, 403, 404, 413, 429].includes(error.status)) {
      await db.delete(openBotClaims).where(and(claimOwner, isNull(openBotClaims.deliveryId)));
    }
    throw error;
  }
  await db.update(openBotClaims).set({ deliveryId: accepted.id }).where(claimOwner);
  const run = normalize(agent, accepted);
  return isPending(run.status) ? run : readOpenBot(run.id);
}

export async function readOpenBot(reference: string) {
  const [, agent, deliveryId, extra] = reference.split(":");
  if (extra !== undefined || !id.safeParse(deliveryId).success) throw new Error("Invalid OpenBot delivery ID");
  const base = `/v1/agents/${authorizedAgent(agent)}`;
  const result = delivery.parse(await callOpenBot(`${base}/deliveries/${deliveryId}`));
  if (result.id !== deliveryId) throw new Error("OpenBot returned a different delivery");

  const run = normalize(agent, result);
  if (!isPending(run.status)) {
    await getDb().delete(openBotClaims).where(and(eq(openBotClaims.agent, agent), eq(openBotClaims.deliveryId, deliveryId)));
  } else if (result.turnId) {
    const pending = approvals.parse(await callOpenBot(base + "/pending"));
    if (pending.approvals.some(approval => approval.turnId === result.turnId)) return { ...run, status: "waiting" as const };
  }
  return run;
}
