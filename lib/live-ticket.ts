import { and, desc, eq, isNull } from "drizzle-orm";
import { getDb } from "../db";
import { assessments, tickets } from "../db/schema";
import { conversationUrl, getRun, parseAssessment, parseBlockedLab, parseCleanup, parseLab, resumeLab, startAssessment, startCleanup, startRun } from "./boxcompute";
import { canResumeLab, cleanupPending, isPending } from "./lab-status";
import { isOpenBotReference } from "./openbot";
import { parseThreadReceipt, readThreadReport, threadHandoffEnabled } from "./thread-inbox";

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
  // Thread handoff: the router delivery only carries a receipt; the lab
  // thread's final report arrives as an inbox file for this request.
  const inboxAnswer = threadHandoffEnabled() ? await readThreadReport(ticket.liveRequest) : null;
  const receipt = threadHandoffEnabled() && openBotRun ? parseThreadReceipt(run.answer) : null;
  const receiptThreadId = receipt && receipt.ticketDeskRequestId === ticket.liveRequest ? receipt.threadId : null;
  const effectiveAnswer = inboxAnswer ?? run.answer;
  const effectivelyCompleted = run.status === "completed" || Boolean(inboxAnswer);
  const report = effectivelyCompleted ? parseLab(effectiveAnswer) : null;
  const ready = report && (!openBotRun || report.ticketDeskRequestId === ticket.liveRequest) ? report : null;
  const blockedReport = effectivelyCompleted && !ready ? parseBlockedLab(effectiveAnswer) : null;
  const blocked = blockedReport && (!openBotRun || blockedReport.ticketDeskRequestId === ticket.liveRequest) ? blockedReport : null;
  // An OpenBot agent can end an intermediate turn with progress text while background workers still run, so a completed delivery with no readable report is not necessarily final. Keep polling (bounded by ticket age) instead of freezing the ticket as unreadable before the final report arrives.
  const createdAt = Date.parse(ticket.createdAt);
  const stale = Number.isNaN(createdAt) || Date.now() - createdAt > 2 * 60 * 60 * 1000;
  const pendingReport = openBotRun && effectivelyCompleted && !ready && !blocked && !stale && (run.status === "completed" || Boolean(receiptThreadId));
  const liveStatus = pendingReport ? "running" : effectivelyCompleted && !ready ? (blocked ? "failed" : "unreadable") : run.status;
  const [saved] = await getDb().update(tickets).set({
    liveThreadId: receiptThreadId ?? ticket.liveThreadId ?? null,
    title: ready?.title ?? (effectivelyCompleted && !pendingReport && !ready ? "Lab setup needs attention" : resume ? "Preparing GNS3 lab" : ticket.title),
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
    } : undefined, ticket.liveThreadId);
  const inboxAnswer = threadHandoffEnabled() ? await readThreadReport(assessment.id) : null;
  const effectivelyCompleted = run.status === "completed" || Boolean(inboxAnswer);
  const response = effectivelyCompleted ? parseAssessment(inboxAnswer ?? run.answer) : null;
  const result = response && (!isOpenBotReference(run.id) || response.ticketDeskRequestId === assessment.id)
    ? { verdict: response.verdict, feedback: response.feedback } : null;
  const receipt = threadHandoffEnabled() && isOpenBotReference(run.id) ? parseThreadReceipt(run.answer) : null;
  const assessmentAge = Date.parse(assessment.createdAt);
  const awaitingThread = Boolean(receipt && receipt.ticketDeskRequestId === assessment.id)
    && !Number.isNaN(assessmentAge) && Date.now() - assessmentAge <= 2 * 60 * 60 * 1000;
  const status = effectivelyCompleted && !result ? (awaitingThread ? "running" : "unreadable") : run.status;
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
    : await startCleanup(key, ticket.cleanupRequest, ticket.liveConversationId!, ticket.labDetails, ticket.liveThreadId);
  const inboxAnswer = threadHandoffEnabled() ? await readThreadReport(ticket.cleanupRequest) : null;
  const effectivelyCompleted = run.status === "completed" || Boolean(inboxAnswer);
  const parsed = effectivelyCompleted ? parseCleanup(inboxAnswer ?? run.answer) : null;
  const receipt = threadHandoffEnabled() && isOpenBotReference(run.id) ? parseThreadReceipt(run.answer) : null;
  const cleanupAge = ticket.archivedAt ? Date.parse(ticket.archivedAt) : NaN;
  const awaitingThread = Boolean(receipt && receipt.ticketDeskRequestId === ticket.cleanupRequest)
    && !Number.isNaN(cleanupAge) && Date.now() - cleanupAge <= 2 * 60 * 60 * 1000;
  let status: typeof tickets.$inferSelect["cleanupStatus"] = effectivelyCompleted ? (awaitingThread && !parsed ? "running" : "unreadable") : run.status;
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
