declare namespace Cloudflare {
  interface Env {
    DB?: D1Database;
    BOXCOMPUTE_API_KEY?: string;
    TICKET_DESK_LIVE_CODE?: string;
    TICKET_DESK_BOXCOMPUTE?: string;
    TICKET_DESK_VPS?: string;
    OPENBOT_AUTOMATION_DIR?: string;
    OPENBOT_SCRATCH_AGENT_ID?: string;
    OPENBOT_BRANCH_AGENT_ID?: string;
    TICKET_DESK_PUBLIC_ORIGIN?: string;
    BUCKET?: R2Bucket;
  }
}
