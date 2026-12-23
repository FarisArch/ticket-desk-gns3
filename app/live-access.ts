import { cookies, headers } from "next/headers";
import { env } from "cloudflare:workers";
import { liveAccessToken, liveConfig, safeEqual } from "../lib/boxcompute";

const liveCookie = "__Host-gns3-ticket-live";

export async function canStartLiveRun() {
  const config = liveConfig();
  const token = env.TICKET_DESK_BOXCOMPUTE === "1"
    ? (await headers()).get("X-GNS3-Ticket-Live")
    : (await cookies()).get(liveCookie)?.value;
  return Boolean(config && token && safeEqual(token, await liveAccessToken(config.code)));
}

export async function unlockLive(code: FormDataEntryValue | null) {
  const config = liveConfig();
  if (!config || typeof code !== "string" || !safeEqual(code, config.code)) return null;
  const token = await liveAccessToken(config.code);
  return { token, cookie: `${liveCookie}=${token}; Path=/; Max-Age=2592000; Secure; HttpOnly; SameSite=Lax` };
}
