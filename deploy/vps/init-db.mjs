import { readFileSync, readdirSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";

const db = new DatabaseSync(process.env.TICKET_DESK_DB_PATH || "/data/tickets.sqlite");
const hasTable = name => Boolean(db.prepare("SELECT 1 FROM sqlite_master WHERE type='table' AND name=?").get(name));
const ticketColumns = () => new Set(db.prepare("PRAGMA table_info(tickets)").all().map(column => column.name));
const required = ["live_request", "lab_details", "cleanup_status"];
try {
  db.exec("PRAGMA journal_mode = WAL; PRAGMA foreign_keys = ON");
  if (!hasTable("tickets") && !hasTable("ticket_assessments")) {
    db.exec("BEGIN IMMEDIATE");
    try {
      for (const name of readdirSync("drizzle").filter(name => /^\d+_.+\.sql$/.test(name)).sort()) {
        db.exec(readFileSync("drizzle/" + name, "utf8"));
      }
      db.exec("COMMIT");
    } catch (error) {
      db.exec("ROLLBACK");
      throw error;
    }
  }
  const columns = ticketColumns();
  if (!hasTable("ticket_assessments") || required.some(column => !columns.has(column))) {
    throw new Error("The restored database must include Ticket Desk migrations through 0003");
  }
  if (!hasTable("openbot_claims")) db.exec(readFileSync("drizzle/0004_openbot_claims.sql", "utf8"));
  if (!ticketColumns().has("live_thread_id")) db.exec(readFileSync("drizzle/0005_thread_handoff.sql", "utf8"));
} finally {
  db.close();
}
