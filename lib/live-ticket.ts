import { and, desc, eq, isNull } from "drizzle-orm";
import { getDb } from "../db";
import { assessments, tickets } from "../db/schema";
import { conversationUrl, getRun, parseAssessment, parseBlockedLab, parseCleanup, parseLab, resumeLab, startAssessment, startCleanup, startRun } from "./boxcompute";
import { canResumeLab, cleanupPending, isPending } from "./lab-status";
import { isOpenBotReference } from "./openbot";

export function canManageLiveTicket(key: string, ticket: { liveConversationId: string | null; liveRunId?: string | null }) {
  return Boolean(isOpenBotReference(ticket.liveConversationId) || isOpenBotReference(ticket.liveRunId) || key);
}

export async function findLiveTicket(ownerId: string, id: number) {
  const [ticket] = await getDb().select().from(tickets)
    .where(and(eq(tickets.id, id), eq(tickets.ownerId, ownerId)));
  return ticket?.liveRequest ? ticket : null;
}

export async function latestAssessment(ticketId: number) {
  const [assessment] = await getDb().select().from(assessments)
    .where(eq(assessments.ticketId, ticketId))
    .orderBy(desc(assessments.createdAt), desc(assessments.id)).limit(1);
  return assessment ?? null;
}

export async function syncLab(key: string, ticket: typeof tickets.$inferSelect, allowStart = false, resume = false) {
  const reimport = allowStart && ticket.liveStatus === "unreadable" && Boolean(ticket.liveRunId);
  if (!ticket.liveRequest || !ticket.liveStatus || ticket.archivedAt) return ticket.liveStatus;
  if (resume ? !canResumeLab(ticket.liveStatus, ticket.liveRunId, ticket.liveConversationId)
    : !isPending(ticket.liveStatus) && !reimport) return ticket.liveStatus;
  if (!ticket.liveRunId && !allowStart) return ticket.liveStatus;
  const run = resume
    ? await resumeLab(key, ticket.liveRunId!, ticket.liveConversationId!)
    : ticket.liveRunId
      ? await getRun(key, ticket.liveRunId)
      : await startRun(key, ticket.liveRequest, ticket.mode, ticket.topic, ticket.difficulty, ticket.liveConversationId);
  const openBotRun = isOpenBotReference(run.id);
  const report = run.status === "completed" ? parseLab(run.answer) : null;
  const ready = report && (!openBotRun || report.ticketDeskRequestId === ticket.liveRequest) ? report : null;
  const blockedReport = run.status === "completed" && !ready ? parseBlockedLab(run.answer) : null;
  const blocked = blockedReport && (!openBotRun || blockedReport.ticketDeskRequestId === ticket.liveRequest) ? blockedReport : null;
  // An OpenBot agent can end an intermediate turn with progress text while background workers still run, so a completed delivery with no readable report is not necessarily final. Keep polling (bounded by ticket age) instead of freezing the ticket as unreadable before the final report arrives.
  const createdAt = Date.parse(ticket.createdAt);
  const stale = Number.isNaN(createdAt) || Date.now() - createdAt > 2 * 60 * 60 * 1000;
  const pendingReport = openBotRun && run.status === "completed" && !ready && !blocked && !stale;
  const liveStatus = pendingReport ? "running" : run.status === "completed" && !ready ? (blocked ? "failed" : "unreadable") : run.status;
  const [saved] = await getDb().update(tickets).set({
    title: ready?.title ?? (run.status === "completed" && !pendingReport ? "Lab setup needs attention" : resume ? "Preparing GNS3 lab" : ticket.title),
    ...(ready ? {
      location: ready.location,
      symptoms: ready.symptoms,
      verification: "Re-test the reported traffic paths after applying your fix. Record which checks pass and confirm that paths already working still pass.",
      solution: [ready.solution, "Agent verification: " + ready.verification, "Lab readiness check: " + ready.lab.readinessCheck].join("\n\n"),
      labDetails: ready.lab,
    } : {}),
    labBlockReason: blocked?.reason ?? null,
    liveRunId: run.id,
    liveConversationId: run.conversationId ?? ticket.liveConversationId,
    liveChatUrl: conversationUrl(run.url) ?? ticket.liveChatUrl,
    liveStatus,
  }).where(and(
    eq(tickets.id, ticket.id),
    eq(tickets.liveStatus, ticket.liveStatus),
    isNull(tickets.archivedAt),
    ticket.liveRunId ? eq(tickets.liveRunId, ticket.liveRunId) : isNull(tickets.liveRunId),
  ))
    .returning({ status: tickets.liveStatus });
  return saved?.status ?? (await findLiveTicket(ticket.ownerId, ticket.id))?.liveStatus ?? liveStatus;
}

export async function syncAssessment(
  key: string,
  ticket: typeof tickets.$inferSelect,
  assessment: typeof assessments.$inferSelect,
  allowStart = false,
) {
  if (!isPending(assessment.status) || (!assessment.runId && !allowStart)) return assessment.status;
  if (!assessment.runId && !ticket.liveConversationId) return assessment.status;
  const run = assessment.runId
    ? await getRun(key, assessment.runId)
    : await startAssessment(key, assessment.id, ticket.liveConversationId!, assessment.answer, ticket.labDetails ? {
      projectId: ticket.labDetails.projectId,
      projectName: ticket.labDetails.projectName,
      symptoms: ticket.symptoms,
      solution: ticket.solution,
    } : undefined);
  const response = run.status === "completed" ? parseAssessment(run.answer) : null;
  const result = response && (!isOpenBotReference(run.id) || response.ticketDeskRequestId === assessment.id)
    ? { verdict: response.verdict, feedback: response.feedback } : null;
  const status = run.status === "completed" && !result ? "unreadable" : run.status;
  const [saved] = await getDb().update(assessments).set({
    ...result,
    runId: run.id,
    chatUrl: conversationUrl(run.url) ?? assessment.chatUrl,
    status,
  }).where(and(eq(assessments.id, assessment.id), eq(assessments.status, assessment.status)))
    .returning({ status: assessments.status });
  return saved?.status ?? (await latestAssessment(ticket.id))?.status ?? status;
}

export function cleanupEligible(ticket: Pick<typeof tickets.$inferSelect, "mode" | "liveStatus" | "labDetails" | "liveConversationId">) {
  // Only isolated scratch labs are ever closed. The Branch lab is a designated, shared project.
  return ticket.mode === "scratch" && ticket.liveStatus === "completed" && Boolean(ticket.labDetails) &&
    Boolean(ticket.liveConversationId);
}

export async function syncCleanup(key: string, ticket: typeof tickets.$inferSelect, allowStart = false) {
  if (!ticket.archivedAt || !cleanupEligible(ticket) || !cleanupPending(ticket.cleanupStatus) || !ticket.cleanupRequest || !ticket.labDetails) return ticket.cleanupStatus ?? null;
  if (!ticket.cleanupRunId && (!allowStart || !ticket.liveConversationId)) return ticket.cleanupStatus ?? null;
  const run = ticket.cleanupRunId
    ? await getRun(key, ticket.cleanupRunId)
    : await startCleanup(key, ticket.cleanupRequest, ticket.liveConversationId!, ticket.labDetails);
  const parsed = run.status === "completed" ? parseCleanup(run.answer) : null;
  let status: typeof tickets.$inferSelect["cleanupStatus"] = run.status === "completed" ? "unreadable" : run.status;
  let note: string | null = ticket.cleanupNote;
  if (parsed?.cleanupStatus === "closed" && parsed.ticketDeskRequestId === ticket.cleanupRequest) {
    if (parsed.projectId === ticket.labDetails.projectId && parsed.projectName === ticket.labDetails.projectName) {
      status = "closed";
      note = parsed.verification;
    } else {
      status = "needs_confirmation";
      note = "The reported project does not match this ticket. Check the saved project in GNS3.";
    }
  } else if (parsed?.cleanupStatus === "deleted" && !isOpenBotReference(run.id)
    && parsed.projectId === ticket.labDetails.projectId && parsed.projectName === ticket.labDetails.projectName) {
    // Existing BoxCompute deletion runs may finish after the upgrade.
    status = "deleted";
    note = "Stopped " + parsed.nodesStopped + " node(s) and deleted " + parsed.projectName + ". " + parsed.verification;
  } else if (parsed?.cleanupStatus === "needs_confirmation" && parsed.ticketDeskRequestId === ticket.cleanupRequest) {
    status = "needs_confirmation";
    note = parsed.reason;
  }
  const [saved] = await getDb().update(tickets).set({
    cleanupRunId: run.id, cleanupChatUrl: conversationUrl(run.url) ?? ticket.cleanupChatUrl,
    cleanupStatus: status, cleanupNote: note,
  }).where(and(eq(tickets.id, ticket.id), eq(tickets.cleanupRequest, ticket.cleanupRequest), eq(tickets.cleanupStatus, ticket.cleanupStatus!)))
    .returning({ status: tickets.cleanupStatus });
  return saved?.status ?? status;
}
