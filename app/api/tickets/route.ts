import { and, desc, eq, isNotNull, isNull } from "drizzle-orm";
import { env } from "cloudflare:workers";
import { getTicketOwner, liveOwner, newGuest } from "../../ticket-owner";
import { canStartLiveRun, unlockLive } from "../../live-access";
import { liveConfig, liveModeAvailable } from "../../../lib/boxcompute";
import { canManageLiveTicket, cleanupEligible, findLiveTicket, latestAssessment, syncAssessment, syncCleanup, syncLab } from "../../../lib/live-ticket";
import { cleanupPending, cleanupRetryable, isPending } from "../../../lib/lab-status";
import { getDb } from "../../../db";
import { assessments, tickets } from "../../../db/schema";
import { catalog } from "../../../lib/catalog";
import { isMode } from "../../../lib/modes";
import { z } from "zod";
import { isOpenBotReference, openBotConversation } from "../../../lib/openbot";

function redirectTo(query: URLSearchParams, preview: boolean, live?: string, ...cookies: (string | undefined)[]) {
  const location = "/?" + query;
  if (preview) return Response.json({ location, live }, { headers: { "Cache-Control": "private, no-store" } });
  const headers = new Headers({ Location: location, "Cache-Control": "private, no-store" });
  for (const cookie of cookies) if (cookie) headers.append("Set-Cookie", cookie);
  return new Response(null, { status: 303, headers });
}

export async function GET(request: Request) {
  const params = new URL(request.url).searchParams;
  const id = Number(params.get("ticket"));
  const ownerId = await getTicketOwner();
  const config = liveConfig();
  const respond = (body: object, status = 200) =>
    Response.json(body, { status, headers: { "Cache-Control": "private, no-store" } });
  if (!config || !ownerId || !(await canStartLiveRun()) || !Number.isSafeInteger(id) || id < 1) {
    return respond({ error: "Ticket progress unavailable." }, 404);
  }
  const ticket = await findLiveTicket(ownerId, id);
  if (!ticket || !canManageLiveTicket(config.key, ticket)) return respond({ error: "Ticket progress unavailable." }, 404);
  try {
    if (params.get("progress") === "cleanup") return respond({ status: await syncCleanup(config.key, ticket) });
    if (params.get("progress") === "assessment") {
      const assessment = await latestAssessment(id);
      return respond({ status: assessment ? await syncAssessment(config.key, ticket, assessment) : null });
    }
    return respond({ status: await syncLab(config.key, ticket) });
  } catch {
    return respond({ error: "The agent provider is temporarily unavailable." }, 503);
  }
}

export async function POST(request: Request) {
  const origin = request.headers.get("origin");
  const preview = env.TICKET_DESK_BOXCOMPUTE === "1";
  const siteOrigin = new URL(request.url).origin;
  const allowedOrigin = env.TICKET_DESK_PUBLIC_ORIGIN;
  const ownerId = await getTicketOwner();

  if (preview) {
    // BoxCompute may omit or rewrite Origin. An authenticated browser-storage
    // request carries a non-simple header, which cross-origin forms cannot set.
    if (!ownerId || request.headers.get("X-GNS3-Ticket-Redirect") !== "json") {
      return new Response("Open the BoxCompute preview directly and reload to initialize browser storage.", { status: 428 });
    }
  } else if (env.TICKET_DESK_VPS === "1" ? !allowedOrigin || origin !== allowedOrigin
    : !origin || (origin !== siteOrigin && origin !== allowedOrigin &&
      origin !== "https://" + request.headers.get("host"))) {
    return new Response("Invalid request origin.", { status: 403 });
  }

  const form = await request.formData().catch(() => null);
  if (!form) return new Response("Invalid ticket request.", { status: 400 });

  const redirect = (query: URLSearchParams, ...cookies: (string | undefined)[]) =>
    redirectTo(query, preview, undefined, ...cookies);
  const action = form.get("action");
  const db = getDb();
  if (action === "unlock-live") {
    const unlocked = await unlockLive(form.get("code"));
    if (!unlocked) return redirect(new URLSearchParams({ error: "live-access" }));
    const guest = ownerId ? undefined : newGuest();
    return redirectTo(new URLSearchParams(), preview, unlocked.token, unlocked.cookie, guest?.cookie);
  }

  if (action === "generate" || action === "generate-live") {
    const mode = form.get("mode");
    const topic = form.get("topic");
    const difficulty = form.get("difficulty");
    if (!isMode(mode)) return new Response("Choose a lab mode.", { status: 400 });
    const matches = catalog[mode].filter(scenario =>
      (!topic || scenario.topic === topic) && (!difficulty || scenario.difficulty === difficulty));
    if (!matches.length) return redirect(new URLSearchParams({ mode, error: "no-match" }));

    const alreadyEnabled = action === "generate-live" && await canStartLiveRun();
    const unlocked = action === "generate-live" && !alreadyEnabled ? await unlockLive(form.get("code")) : null;
    const session = unlocked && (preview || env.TICKET_DESK_VPS === "1")
      ? { ownerId: liveOwner, cookie: undefined }
      : ownerId ? { ownerId, cookie: undefined } : newGuest();
    const [latest] = await db.select({ title: tickets.title }).from(tickets)
      .where(and(eq(tickets.ownerId, session.ownerId), eq(tickets.mode, mode)))
      .orderBy(desc(tickets.id)).limit(1);
    const alternatives = matches.filter(scenario => scenario.title !== latest?.title);
    const pool = alternatives.length ? alternatives : matches;
    const scenario = pool[Math.floor(Math.random() * pool.length)];
    if (action === "generate-live") {
      const config = liveConfig();
      if (!config || !liveModeAvailable(mode) || (!alreadyEnabled && !unlocked)) {
        return redirect(new URLSearchParams({ mode, error: "live-access" }));
      }
      const requestId = form.get("requestId");
      if (!z.string().uuid().safeParse(requestId).success) {
        return new Response("Invalid request ID.", { status: 400 });
      }
      const runRequestId = requestId as string;
      await db.insert(tickets).values({
        ownerId: session.ownerId, mode, liveRequest: runRequestId, liveStatus: "starting", liveConversationId: openBotConversation(mode),
        topic: scenario.topic, difficulty: scenario.difficulty,
        title: "Preparing GNS3 lab", location: "", symptoms: "", verification: "", solution: "",
        createdAt: new Date().toISOString(),
      }).onConflictDoNothing({ target: tickets.liveRequest });
      const [saved] = await db.select().from(tickets)
        .where(and(eq(tickets.ownerId, session.ownerId), eq(tickets.liveRequest, runRequestId)));
      if (!saved) return new Response("Request ID already in use.", { status: 409 });

      const query = new URLSearchParams({ ticket: String(saved.id), mode: saved.mode });
      if (!saved.liveRunId) {
        try {
          await syncLab(config.key, saved, true);
        } catch {
          query.set("error", "live-provider");
        }
      }
      return redirectTo(query, preview, unlocked?.token, unlocked?.cookie, session.cookie);
    }
    const [created] = await db.insert(tickets).values({
      ...scenario,
      ownerId: session.ownerId,
      mode,
      createdAt: new Date().toISOString(),
    }).returning({ id: tickets.id });
    return redirect(new URLSearchParams({ ticket: String(created.id), mode }), session.cookie);
  }

  if (action === "refresh-live" || action === "resume-live" || action === "submit-answer" || action === "refresh-assessment") {
    const id = Number(form.get("ticket"));
    const config = liveConfig();
    if (!config || !ownerId || !(await canStartLiveRun()) || !Number.isSafeInteger(id) || id < 1) {
      return redirect(new URLSearchParams({ error: "live-access" }));
    }
    const saved = await findLiveTicket(ownerId, id);
    if (!saved || saved.archivedAt || !canManageLiveTicket(config.key, saved)) return redirect(new URLSearchParams({ error: "ticket-unavailable" }));
    const query = new URLSearchParams({ ticket: String(id), mode: saved.mode });
    if (action === "refresh-live" || action === "resume-live") {
      try {
        await syncLab(config.key, saved, true, action === "resume-live");
      } catch {
        query.set("error", "live-provider");
      }
      return redirect(query);
    }

    if (saved.liveStatus !== "completed" || !saved.labDetails || !saved.liveConversationId) {
      return redirect(new URLSearchParams({ ...Object.fromEntries(query), error: "ticket-unavailable" }));
    }
    if (action === "submit-answer") {
      const submission = z.object({
        id: z.string().uuid(),
        answer: z.string().trim().min(1).max(6000),
      }).safeParse({ id: form.get("requestId"), answer: form.get("answer") });
      if (!submission.success) {
        query.set("error", "invalid-answer");
        return redirect(query);
      }
      await db.insert(assessments).values({
        ...submission.data, ticketId: id, createdAt: new Date().toISOString(), status: "starting",
      }).onConflictDoNothing();
    }
    const attempt = await latestAssessment(id);
    if (attempt && isPending(attempt.status)) {
      try {
        await syncAssessment(config.key, saved, attempt, true);
      } catch {
        query.set("error", "live-provider");
      }
    }
    return redirect(query);
  }

  if (action === "retry-cleanup" || action === "refresh-cleanup") {
    const id = Number(form.get("ticket"));
    const config = liveConfig();
    if (!config || !ownerId || !(await canStartLiveRun()) || !Number.isSafeInteger(id) || id < 1) {
      return redirect(new URLSearchParams({ error: "live-access" }));
    }
    const saved = await findLiveTicket(ownerId, id);
    const query = new URLSearchParams({ ticket: String(id), view: "archive", mode: saved?.mode ?? "scratch" });
    if (action === "refresh-cleanup" && saved && canManageLiveTicket(config.key, saved)) {
      try { await syncCleanup(config.key, saved, true); } catch { query.set("error", "live-provider"); }
      return redirect(query);
    }
    if (!saved || !saved.archivedAt || !cleanupEligible(saved) || !canManageLiveTicket(config.key, saved)
      || !cleanupRetryable(saved.cleanupStatus)) {
      query.set("error", "ticket-unavailable");
      return redirect(query);
    }
    const [reset] = await db.update(tickets).set({
      cleanupRequest: crypto.randomUUID(), cleanupRunId: null, cleanupStatus: "starting",
      cleanupNote: null, cleanupChatUrl: null,
    }).where(and(eq(tickets.id, id), eq(tickets.ownerId, ownerId), isNotNull(tickets.archivedAt),
      saved.cleanupStatus ? eq(tickets.cleanupStatus, saved.cleanupStatus) : isNull(tickets.cleanupStatus))).returning();
    try { if (reset) await syncCleanup(config.key, reset, true); } catch { query.set("error", "live-provider"); }
    return redirect(query);
  }

  if (action !== "archive" && action !== "reopen") {
    return new Response("Unknown ticket action.", { status: 400 });
  }
  if (!ownerId) return redirect(new URLSearchParams({ error: "ticket-unavailable" }));
  const id = Number(form.get("ticket"));
  if (!Number.isSafeInteger(id) || id < 1) return new Response("Invalid ticket ID.", { status: 400 });
  const archive = action === "archive";
  const ticket = await findLiveTicket(ownerId, id);
  const config = liveConfig();
  if (archive && ticket && isOpenBotReference(ticket.liveConversationId)
    && (isPending(ticket.liveStatus) || isPending((await latestAssessment(id))?.status))) {
    return redirect(new URLSearchParams({ ticket: String(id), mode: ticket.mode, error: "run-in-progress" }));
  }
  if (!archive && (ticket?.cleanupStatus === "deleted" || cleanupPending(ticket?.cleanupStatus))) {
    return redirect(new URLSearchParams({ ticket: String(id), view: "archive", error: "ticket-unavailable" }));
  }
  const cleanupRequest = archive && config && ticket && cleanupEligible(ticket)
    && canManageLiveTicket(config.key, ticket) && !ticket.cleanupStatus ? crypto.randomUUID() : null;
  const [changed] = await db.update(tickets).set({
    archivedAt: archive ? new Date().toISOString() : null,
    ...(!archive ? { cleanupRequest: null, cleanupRunId: null, cleanupStatus: null, cleanupNote: null, cleanupChatUrl: null }
      : cleanupRequest ? { cleanupRequest, cleanupStatus: "starting" as const } : {}),
  }).where(and(
    eq(tickets.id, id),
    eq(tickets.ownerId, ownerId),
    archive ? isNull(tickets.archivedAt) : isNotNull(tickets.archivedAt),
    ticket?.cleanupStatus ? eq(tickets.cleanupStatus, ticket.cleanupStatus) : isNull(tickets.cleanupStatus),
  )).returning();
  if (!changed) return redirect(new URLSearchParams({ error: "ticket-unavailable" }));
  if (config && cleanupRequest) {
    try { await syncCleanup(config.key, changed, true); } catch { /* The archive page can retry dispatch. */ }
  }
  return redirect(new URLSearchParams({
    ticket: String(id),
    view: archive ? "archive" : "active",
    mode: changed.mode,
  }));
}
