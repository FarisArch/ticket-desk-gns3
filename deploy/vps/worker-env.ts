import { readFileSync } from "node:fs";
import { DatabaseSync, type SQLInputValue } from "node:sqlite";

let db: DatabaseSync | undefined;

function prepare(sql: string, params: SQLInputValue[] = []) {
  function statement() {
    db ??= new DatabaseSync(process.env.TICKET_DESK_DB_PATH || "/data/tickets.sqlite");
    return db.prepare(sql);
  }
  return {
    bind: (...values: SQLInputValue[]) => prepare(sql, values),
    all: async () => ({ results: statement().all(...params) }),
    raw: async () => {
      const query = statement();
      query.setReturnArrays(true);
      return query.all(...params);
    },
    run: async () => statement().run(...params),
    first: async () => statement().get(...params) ?? null,
  };
}

export const env = {
  ...process.env,
  TICKET_DESK_VPS: "1",
  TICKET_DESK_BOXCOMPUTE: undefined,
  TICKET_DESK_LIVE_CODE: process.env.TICKET_DESK_LIVE_CODE_FILE
    ? readFileSync(process.env.TICKET_DESK_LIVE_CODE_FILE, "utf8").trim()
    : process.env.TICKET_DESK_LIVE_CODE,
  DB: { prepare },
};
