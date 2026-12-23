declare namespace Cloudflare {
  interface Env {
    DB?: D1Database;
    BOXCOMPUTE_API_KEY?: string;
    TICKET_DESK_LIVE_CODE?: string;
    TICKET_DESK_BOXCOMPUTE?: string;
    TICKET_DESK_VPS?: string;
    TICKET_DESK_BRIDGE_URL?: string;
    TICKET_DESK_BRIDGE_TOKEN?: string;
    CF_ACCESS_CLIENT_ID?: string;
    CF_ACCESS_CLIENT_SECRET?: string;
    OPENBOT_AUTOMATION_DIR?: string;
    OPENBOT_SCRATCH_AGENT_ID?: string;
    OPENBOT_BRANCH_AGENT_ID?: string;
    TICKET_DESK_PUBLIC_ORIGIN?: string;
    TICKET_DESK_THREAD_HANDOFF?: string;
    TICKET_DESK_THREAD_INBOX_DIR?: string;
    TICKET_DESK_THREAD_INBOX_HOST_DIR?: string;
    BUCKET?: R2Bucket;
  }
}
