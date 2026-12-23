import { sql } from "drizzle-orm";
import { index, integer, sqliteTable, text, uniqueIndex } from "drizzle-orm/sqlite-core";
import type { Mode } from "../lib/modes";
import type { CleanupStatus, LabDetails, RunStatus } from "../lib/lab-status";

export const tickets = sqliteTable("tickets", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  ownerId: text("owner_id").notNull(),
  mode: text("mode").$type<Mode>().notNull(),
  topic: text("topic").notNull(),
  difficulty: text("difficulty").notNull(),
  title: text("title").notNull(),
  location: text("location").notNull(),
  symptoms: text("symptoms").notNull(),
  verification: text("verification").notNull(),
  solution: text("solution").notNull(),
  createdAt: text("created_at").notNull(),
  archivedAt: text("archived_at"),
  liveRequest: text("live_request").unique(),
  liveRunId: text("live_run_id"),
  liveChatUrl: text("live_chat_url"),
  liveStatus: text("live_status").$type<RunStatus>(),
  liveConversationId: text("live_conversation_id"),
  liveThreadId: text("live_thread_id"),
  labDetails: text("lab_details", { mode: "json" }).$type<LabDetails>(),
  labBlockReason: text("lab_block_reason"),
  cleanupRequest: text("cleanup_request"),
  cleanupRunId: text("cleanup_run_id"),
  cleanupChatUrl: text("cleanup_chat_url"),
  cleanupStatus: text("cleanup_status").$type<CleanupStatus>(),
  cleanupNote: text("cleanup_note"),
}, (table) => [index("ticket_owner_status").on(table.ownerId, table.archivedAt, table.id)]);


export const assessments = sqliteTable("ticket_assessments", {
  id: text("id").primaryKey(),
  ticketId: integer("ticket_id").notNull().references(() => tickets.id),
  answer: text("answer").notNull(),
  createdAt: text("created_at").notNull(),
  status: text("status").$type<RunStatus>().notNull(),
  runId: text("run_id"),
  chatUrl: text("chat_url"),
  verdict: text("verdict").$type<"correct" | "partially_correct" | "incorrect" | "needs_evidence">(),
  feedback: text("feedback"),
}, table => [
  index("assessment_ticket_created").on(table.ticketId, table.createdAt),
  uniqueIndex("assessment_ticket_pending").on(table.ticketId)
    .where(sql`status IN ('starting', 'running', 'waiting')`),
]);

export const openBotClaims = sqliteTable("openbot_claims", {
  agent: text("agent").primaryKey(),
  requestId: text("request_id").notNull(),
  deliveryId: text("delivery_id"),
  createdAt: integer("created_at").notNull(),
});
