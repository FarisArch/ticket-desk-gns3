import { env } from "cloudflare:workers";

function required(name: "TICKET_DESK_BRIDGE_URL" | "TICKET_DESK_BRIDGE_TOKEN" | "CF_ACCESS_CLIENT_ID" | "CF_ACCESS_CLIENT_SECRET") {
  const value = env[name];
  return typeof value === "string" ? value : "";
}

export function bridgeConfigured() {
  return Boolean(required("TICKET_DESK_BRIDGE_URL") && required("TICKET_DESK_BRIDGE_TOKEN") &&
    required("CF_ACCESS_CLIENT_ID") && required("CF_ACCESS_CLIENT_SECRET"));
}

function bridgeEndpoint(path: string) {
  if (!path.startsWith("/") || path.startsWith("//")) throw new Error("Invalid bridge path");
  let base: URL;
  try {
    base = new URL(required("TICKET_DESK_BRIDGE_URL"));
  } catch {
    throw new Error("Invalid Ticket Desk bridge URL");
  }
  if (base.protocol !== "https:" || base.username || base.password || base.search || base.hash ||
    (base.pathname !== "/" && base.pathname !== "")) {
    throw new Error("Invalid Ticket Desk bridge URL");
  }
  return base.origin + path;
}

export async function bridgeFetch(path: string, options: { method?: "GET" | "POST"; body?: string; timeoutMs?: number } = {}) {
  if (!bridgeConfigured()) throw new Error("Ticket Desk bridge is not configured");
  const headers: Record<string, string> = {
    Authorization: "Bearer " + required("TICKET_DESK_BRIDGE_TOKEN"),
    "CF-Access-Client-Id": required("CF_ACCESS_CLIENT_ID"),
    "CF-Access-Client-Secret": required("CF_ACCESS_CLIENT_SECRET"),
    Accept: "application/json",
  };
  if (options.body !== undefined) headers["Content-Type"] = "application/json";
  return fetch(bridgeEndpoint(path), {
    method: options.method ?? "GET",
    headers,
    body: options.body,
    cache: "no-store",
    redirect: "manual",
    signal: AbortSignal.timeout(options.timeoutMs ?? 12_000),
  });
}
