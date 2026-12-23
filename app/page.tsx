import { and, desc, eq } from "drizzle-orm";
import { env } from "cloudflare:workers";
import { getDb } from "../db";
import { tickets } from "../db/schema";
import { catalog } from "../lib/catalog";
import { isMode, modes } from "../lib/modes";
import { getTicketOwner } from "./ticket-owner";
import { GenerateForm } from "./generate-form";
import { PreviewSession } from "./preview-session";
import { canStartLiveRun } from "./live-access";
import { liveConfig, liveModeAvailable } from "../lib/boxcompute";
import { canManageLiveTicket, cleanupEligible, latestAssessment } from "../lib/live-ticket";
import { canResumeLab, cleanupPending, cleanupRetryable, isPending } from "../lib/lab-status";
import type { RunStatus } from "../lib/lab-status";
import { RunProgress } from "./run-progress";

import { renderDevices, renderNetwork } from "./topology.mjs";

export const dynamic = "force-dynamic";

function first(value: string | string[] | undefined) {
  return Array.isArray(value) ? value[0] : value;
}
const ticketCode = (id: number) => "NOC-" + String(id).padStart(4, "0");
const dateFormat = new Intl.DateTimeFormat("en", { dateStyle: "medium", timeZone: "UTC" });

export default async function Page({ searchParams }: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const ownerId = await getTicketOwner();
  const boxCompute = env.TICKET_DESK_BOXCOMPUTE === "1";
  const sessionReady = !boxCompute || Boolean(ownerId);
  const liveEnabled = await canStartLiveRun();
  const config = liveConfig();
  const providerLabel = env.TICKET_DESK_VPS === "1" ? "OpenBot" : "BoxCompute";
  const params = await searchParams;
  const archived = first(params.view) === "archive";
  const requestedMode = first(params.mode);
  const mode = isMode(requestedMode) ? requestedMode : "scratch";
  const query = archived ? (first(params.q) ?? "").trim().slice(0, 150) : "";
  const error = first(params.error);
  const requestedId = Number(first(params.ticket));
  const overview = first(params.view) === "overview" || (!first(params.view) && !requestedId);
  const revealed = first(params.solution) === "show";
  const owner = eq(tickets.ownerId, ownerId ?? "");
  const db = getDb();

  const rows = ownerId ? await db.select({
    id: tickets.id, title: tickets.title, topic: tickets.topic,
    difficulty: tickets.difficulty, mode: tickets.mode, archivedAt: tickets.archivedAt,
  }).from(tickets).where(owner).orderBy(desc(tickets.id)) : [];

  const visible = rows.filter(row => Boolean(row.archivedAt) === archived && (
    !query || [ticketCode(row.id), row.title, row.topic, row.difficulty, modes[row.mode].label]
      .join(" ").toLowerCase().includes(query.toLowerCase())
  ));
  const selected = visible.find(row => row.id === requestedId) ?? visible[0];
  const [detail] = selected ? await db.select({
    id: tickets.id, title: tickets.title, mode: tickets.mode, topic: tickets.topic,
    difficulty: tickets.difficulty, location: tickets.location, symptoms: tickets.symptoms,
    verification: tickets.verification, createdAt: tickets.createdAt, archivedAt: tickets.archivedAt,
    liveStatus: tickets.liveStatus, liveChatUrl: tickets.liveChatUrl,
    liveRunId: tickets.liveRunId, liveConversationId: tickets.liveConversationId, labDetails: tickets.labDetails, labBlockReason: tickets.labBlockReason,
    cleanupStatus: tickets.cleanupStatus, cleanupNote: tickets.cleanupNote, cleanupChatUrl: tickets.cleanupChatUrl,
    ...(revealed && selected.id === requestedId ? { solution: tickets.solution } : {}),
  }).from(tickets).where(and(owner, eq(tickets.id, selected.id))) : [];

  const canManage = Boolean(liveEnabled && config && detail && canManageLiveTicket(config.key, detail));
  const assessment = detail?.labDetails ? await latestAssessment(detail.id) : null;
  const canReveal = !detail?.labDetails || assessment?.verdict === "correct";
  const labBadge = detail?.labDetails ? "Lab ready"
    : isPending(detail?.liveStatus) ? "Setting up lab"
    : detail?.liveStatus === "unreadable" ? "Report import needed"
    : detail?.liveStatus && detail.liveStatus !== "completed" ? "Setup incomplete"
    : detail?.liveStatus ? "Ticket available" : "Sample";

  function href(view: "overview" | "active" | "archive", id?: number, show = false) {
    const link = new URLSearchParams({ view, mode });
    if (view === "archive" && query) link.set("q", query);
    if (id) link.set("ticket", String(id));
    if (show) link.set("solution", "show");
    return "/?" + link;
  }
  const activeCount = rows.filter(row => !row.archivedAt).length;
  const options = {
    scratch: catalog.scratch.map(({ topic, difficulty }) => ({ topic, difficulty })),
    branch: catalog.branch.map(({ topic, difficulty }) => ({ topic, difficulty })),
  };

  return (
    <main className={overview ? "desk dashboard" : "desk"}>
      <header className="masthead">
        <div className="mark" aria-hidden="true">NOC</div>
        <div><h1>NetOps Lab</h1><p>GNS3 Ticket Desk</p></div>
      </header>
      <nav className="views" aria-label="Ticket views">
        <a aria-current={overview ? "page" : undefined} href={href("overview")}>Overview</a>
        <a aria-current={!overview && !archived ? "page" : undefined} href={href("active")}>Active incidents <span>{activeCount}</span></a>
        <a aria-current={archived ? "page" : undefined} href={href("archive")}>Ticket history <span>{rows.length - activeCount}</span></a>
      </nav>
      {boxCompute && <PreviewSession ready={sessionReady} />}
      <section className="page-heading">
        <h2>{overview ? "Operations overview" : archived ? "Ticket history" : "Active incidents"}</h2>
        <span className="badge mode-badge">{liveEnabled ? providerLabel + " enabled" : "Sample scenarios"}</span>
      </section>
      {overview && <section className="metrics" aria-label="Incident totals">
        <a className="metric" href={href("active")}><span>Active incidents</span><strong>{activeCount}</strong></a>
        <a className="metric" href={href("archive")}><span>Archived tickets</span><strong>{rows.length - activeCount}</strong></a>
        <div className="metric"><span>Total tickets</span><strong>{rows.length}</strong></div>
      </section>}
      <GenerateForm key={mode} initialMode={mode} options={options} liveEnabled={liveEnabled}
        liveAvailable={{ scratch: liveModeAvailable("scratch"), branch: liveModeAvailable("branch") }} requestId={crypto.randomUUID()} sessionReady={sessionReady} unlockHistory={env.TICKET_DESK_VPS === "1"}
        agentLabels={env.TICKET_DESK_VPS === "1" ? { scratch: "GNS3 Scratch Lab", branch: "Small Branch agent" } : undefined} />
      <p className="history-note">{liveEnabled && env.TICKET_DESK_BOXCOMPUTE === "1" ? "Live tickets are saved on this BoxCompute VM." : ownerId && !ownerId.startsWith("guest:") ? "Tickets are saved to your account." : "Guest tickets are available in this browser."}</p>
      {error && <p className="alert" role="alert">{({
        "no-match": "No scenario matches those selections. Try a different topic or difficulty.",
        "live-access": "Enter the private access code to generate a live lab.",
        "invalid-answer": "Enter an answer of 1 to 6,000 characters.",
        "run-in-progress": "Wait for the OpenBot run to finish before archiving this ticket.",
        "live-provider": "The agent provider didn’t respond as expected. Refresh the run to retry.",
      }[error] ?? "That ticket is no longer available for this action.")}</p>}
      <div className="workspace">
        <aside aria-labelledby="ticket-list">
          <h2 id="ticket-list">{overview ? "Incident queue" : archived ? "Archived tickets" : "Active tickets"}</h2>
          {archived && <form action="/" className="search">
            <input type="hidden" name="view" value="archive" />
            <input type="hidden" name="mode" value={mode} />
            <input type="search" name="q" aria-label="Search archive" placeholder="Search archive" defaultValue={query} />
            <button type="submit">Search</button>
          </form>}
          <ul className="ticket-list">
            {visible.map(row => <li key={row.id}>
              <a aria-current={selected?.id === row.id ? "true" : undefined} href={href(archived ? "archive" : "active", row.id)}>
                <span>{ticketCode(row.id)} · {row.topic} · {row.difficulty}</span>
                <strong>{row.title}</strong>
              </a>
            </li>)}
          </ul>
          {!visible.length && <p className="muted">{query ? "No matching tickets." : archived ? "No archived tickets yet." : "No active tickets yet."}</p>}
        </aside>
        {!overview && <article className="ticket">
          {detail ? <>
            <div className="meta"><span className="ticket-code">{ticketCode(detail.id)}</span><span className={archived ? "badge" : "badge open"}>{archived ? "Archived" : labBadge}</span><span className="muted">{dateFormat.format(new Date(detail.createdAt))}</span></div>
            <h2>{detail.title}</h2>
            <div className="meta"><span className="badge">{detail.topic}</span><span className="badge">{detail.difficulty}</span><span className="muted">{detail.location}</span></div>
            <p className="mode">{modes[detail.mode].label} · {modes[detail.mode].agent}</p>
            <nav className="ticket-sections" aria-label="Incident sections">
              <a href="#incident-overview">Overview</a>
              {detail.labDetails && <>
                <a href="#incident-topology">Topology</a>
                <a href="#incident-devices">Devices</a>
                <a href="#incident-assessment">Assessment</a>
              </>}
              {canReveal && (!detail.liveStatus || detail.liveStatus === "completed") &&
                <a href="#incident-resolution">Resolution</a>}
            </nav>
            {detail.liveStatus && detail.liveStatus !== "completed" ? <div className="case" id="incident-overview">
              <h3>Lab setup</h3>
              {!canManage && env.TICKET_DESK_VPS === "1" && <p>This run belongs to the original provider. Its history is available here.</p>}
              {isPending(detail.liveStatus) && canManage && !archived
                ? <RunProgress key={"lab-" + detail.id} ticket={detail.id} kind="lab" provider={providerLabel} initial={detail.liveStatus} />
                : <p>{detail.labBlockReason ?? (isPending(detail.liveStatus)
                    ? "Lab setup is in progress."
                    : detail.liveStatus === "unreadable"
                      ? "The agent run finished, but Ticket Desk couldn’t import its lab report."
                      : "The agent did not confirm that the lab is ready.")}</p>}
              <div className="actions">
                {!archived && canManage && (isPending(detail.liveStatus) || detail.liveStatus === "unreadable") && <form action="/api/tickets" method="post">
                  <input type="hidden" name="ticket" value={detail.id} />
                  <button name="action" value="refresh-live">{detail.liveStatus === "unreadable" ? "Import lab report" : detail.liveStatus === "starting" ? "Retry lab setup" : "Refresh status"}</button>
                </form>}
                {!archived && canManage && canResumeLab(detail.liveStatus, detail.liveRunId, detail.liveConversationId) && <form action="/api/tickets" method="post">
                  <input type="hidden" name="ticket" value={detail.id} />
                  <button name="action" value="resume-live">Resume lab setup</button>
                </form>}
                {detail.liveChatUrl && <a className="button" href={detail.liveChatUrl} rel="noreferrer" target="_blank">Open in BoxCompute</a>}
              </div>
            </div> : <div className="case incident-summary" id="incident-overview">
              <section><h3>Reported symptoms</h3><p>{detail.symptoms}</p></section>
              <section><h3>What to verify</h3><p>{detail.verification}</p></section>
            </div>}
            {detail.labDetails && <div className="lab-details">
              <section>
                <h3>GNS3 project</h3>
                <p><strong>{detail.labDetails.projectName}</strong> <span className="muted project-id">{detail.labDetails.projectId}</span></p>
                <p className="multiline">{detail.labDetails.access}</p>
                {detail.liveChatUrl && <a className="button" href={detail.liveChatUrl} rel="noreferrer" target="_blank">Open agent conversation</a>}
              </section>
              <section id="incident-devices">
                <h3>Devices</h3>
                {renderDevices(detail.labDetails.devices)}
              </section>
              <section id="incident-topology">
                <h3>Topology</h3>
                {renderNetwork(detail.labDetails)}
              </section>
              <section className="assessment" id="incident-assessment">
                <h3>Assessment</h3>
                {assessment && <>
                  <p className="multiline">{assessment.answer}</p>
                  {isPending(assessment.status) && canManage && !archived && <>
                    <RunProgress key={assessment.id} ticket={detail.id} kind="assessment" provider={providerLabel} initial={assessment.status} />
                    {assessment.status !== "running" && <div className="actions">
                      <form action="/api/tickets" method="post">
                        <input type="hidden" name="ticket" value={detail.id} />
                        <button name="action" value="refresh-assessment">{assessment.status === "starting" ? "Retry validation" : "Refresh validation"}</button>
                      </form>
                      {assessment.chatUrl && <a className="button" href={assessment.chatUrl} rel="noreferrer" target="_blank">Open in BoxCompute</a>}
                    </div>}
                  </>}
                  {assessment.verdict && assessment.feedback && <div className="solution assessment-result" data-verdict={assessment.verdict}>
                    <h3>{{ correct: "Correct", partially_correct: "Partially correct", incorrect: "Incorrect",
                      needs_evidence: "More evidence needed" }[assessment.verdict]}</h3>
                    <p className="multiline">{assessment.feedback}</p>
                  </div>}
                  {!isPending(assessment.status) && !assessment.verdict && <p className="alert">Validation didn’t return a result. You can submit the answer again.</p>}
                </>}
                {canManage && !archived && detail.liveConversationId && !isPending(assessment?.status) &&
                  <form action="/api/tickets" method="post" className="answer-form">
                    <input type="hidden" name="ticket" value={detail.id} />
                    <input type="hidden" name="requestId" value={crypto.randomUUID()} />
                    <label htmlFor="learner-answer">{assessment ? "Revise your diagnosis and fix" : "Diagnosis, fix, and verification evidence"}</label>
                    <textarea id="learner-answer" name="answer" required maxLength={6000} rows={6} defaultValue={assessment?.answer} />
                    <button className="primary" name="action" value="submit-answer">Submit answer</button>
                  </form>}
              </section>
            </div>}
            {archived && detail.labDetails && (detail.cleanupStatus || (canManage && cleanupEligible(detail))) && <div className="case">
              <h3>Lab cleanup</h3>
              {cleanupPending(detail.cleanupStatus) && canManage
                ? <RunProgress key={"cleanup-" + detail.id} ticket={detail.id} kind="cleanup" initial={detail.cleanupStatus as RunStatus} provider={providerLabel} />
                : detail.cleanupStatus === "closed"
                  ? <p>Nodes stopped and project closed. {detail.cleanupNote}</p>
                  : detail.cleanupStatus === "deleted"
                    ? <p>Nodes stopped and project deleted. {detail.cleanupNote?.replace(/^Stopped/, "Agent stopped")}</p>
                    : detail.cleanupStatus
                      ? <p className="alert">Project closure has not been verified. {detail.cleanupNote}</p>
                      : null}
              <div className="actions">
                {canManage && cleanupEligible(detail) && cleanupRetryable(detail.cleanupStatus) && <form action="/api/tickets" method="post">
                  <input type="hidden" name="ticket" value={detail.id} />
                  <button name="action" value="retry-cleanup">{detail.cleanupStatus ? "Retry closing lab" : "Close lab"}</button>
                </form>}
                {canManage && cleanupPending(detail.cleanupStatus) && <form action="/api/tickets" method="post">
                  <input type="hidden" name="ticket" value={detail.id} />
                  <button name="action" value="refresh-cleanup">Refresh status</button>
                </form>}
                {detail.cleanupChatUrl && <a className="button" href={detail.cleanupChatUrl} rel="noreferrer" target="_blank">Open in BoxCompute</a>}
              </div>
            </div>}
            <div className="actions" id="incident-resolution">
              {canReveal && (!detail.liveStatus || detail.liveStatus === "completed") && <a className="button" href={href(archived ? "archive" : "active", detail.id, !detail.solution)}>{detail.solution ? "Hide solution" : "Show solution"}</a>}
              <form action="/api/tickets" method="post">
                <input type="hidden" name="ticket" value={detail.id} />
                <button name="action" value={archived ? "reopen" : "archive"}>{archived ? "Reopen ticket" : "Archive ticket"}</button>
              </form>
            </div>
            {canReveal && detail.solution && <section className="solution"><h3>Root cause and fix</h3><p className="multiline">{detail.solution}</p></section>}
          </> : <>
            <h2>{archived ? "Ticket archive" : "Ready for a lab ticket"}</h2>
            <p className="muted">{archived ? "Archived tickets can be opened again from this view." : "Choose a lab mode and generate a ticket to see the reported symptoms and verification steps."}</p>
          </>}
        </article>}
      </div>
    </main>
  );
}
