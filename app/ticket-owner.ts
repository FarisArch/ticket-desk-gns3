import { cookies, headers } from "next/headers";
import { env } from "cloudflare:workers";
import { getChatGPTUser } from "./chatgpt-auth";
import { canStartLiveRun } from "./live-access";

export const liveOwner = "boxcompute-owner:v1";
const guestCookie = "__Host-gns3-ticket-guest";
const guestTokenPattern = /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/;
const guestLifetimeSeconds = 60 * 60 * 24 * 365;

export async function getTicketOwner(): Promise<string | null> {
  const boxCompute = env.TICKET_DESK_BOXCOMPUTE === "1";
  if ((boxCompute || env.TICKET_DESK_VPS === "1") && await canStartLiveRun()) return liveOwner;
  const token = boxCompute
    ? (await headers()).get("X-GNS3-Ticket-Guest")
    : (await cookies()).get(guestCookie)?.value;
  if (token && guestTokenPattern.test(token)) return guestOwner(token);

  if (boxCompute || env.TICKET_DESK_VPS === "1") return null;

  const user = await getChatGPTUser();
  return user?.userId ?? null;
}

export function newGuest() {
  const token = crypto.randomUUID();
  return {
    ownerId: guestOwner(token),
    cookie: `${guestCookie}=${token}; Path=/; Max-Age=${guestLifetimeSeconds}; Secure; HttpOnly; SameSite=Lax`,
  };
}

function guestOwner(token: string) {
  return "guest:" + token;
}
