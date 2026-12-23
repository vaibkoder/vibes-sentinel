import { toHex } from "../shared/encoding";
import type { Env } from "./env";

const enc = new TextEncoder();

async function hmac(key: BufferSource, data: string): Promise<ArrayBuffer> {
  const k = await crypto.subtle.importKey("raw", key, { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  return crypto.subtle.sign("HMAC", k, enc.encode(data));
}

function safeEqual(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

export interface TgUser {
  id: number;
}

/**
 * Validates Mini App init data per https://core.telegram.org/bots/webapps#validating-data-received-via-the-mini-app
 * Init data is created when the app opens, so we allow a generous window for people who take their time.
 */
export async function verifyInitData(initData: string, botToken: string, maxAgeSeconds = 24 * 3600): Promise<TgUser | null> {
  const params = new URLSearchParams(initData);
  const hash = params.get("hash");
  if (!hash) return null;
  params.delete("hash");

  const dataCheckString = [...params.entries()]
    .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))
    .map(([k, v]) => `${k}=${v}`)
    .join("\n");
  const secret = await hmac(enc.encode("WebAppData"), botToken);
  if (!safeEqual(toHex(await hmac(secret, dataCheckString)), hash)) return null;

  const authDate = Number(params.get("auth_date"));
  if (!authDate || Date.now() / 1000 - authDate > maxAgeSeconds) return null;

  try {
    const user = JSON.parse(params.get("user") ?? "");
    return typeof user.id === "number" ? { id: user.id } : null;
  } catch {
    return null;
  }
}

const memberCache = new Map<number, { ok: boolean; at: number }>();

/** True when GROUP_CHAT_ID is unset, or the user is currently in that group/channel. */
export async function isMember(env: Env, userId: number): Promise<boolean> {
  if (!env.GROUP_CHAT_ID) return true;
  const cached = memberCache.get(userId);
  if (cached && Date.now() - cached.at < 10 * 60_000) return cached.ok;

  const url = `https://api.telegram.org/bot${env.BOT_TOKEN}/getChatMember?chat_id=${encodeURIComponent(env.GROUP_CHAT_ID)}&user_id=${userId}`;
  const res = await fetch(url);
  const body = (await res.json()) as { ok: boolean; result?: { status: string; is_member?: boolean } };
  const status = body.result?.status;
  const ok =
    body.ok && (status === "creator" || status === "administrator" || status === "member" || (status === "restricted" && !!body.result?.is_member));
  memberCache.set(userId, { ok, at: Date.now() });
  return ok;
}

export function botApi(env: Env, method: string, payload: unknown): Promise<Response> {
  return fetch(`https://api.telegram.org/bot${env.BOT_TOKEN}/${method}`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(payload),
  });
}

let cachedUsername: string | undefined;
/** The bot's @username: from config if set, otherwise asked of Telegram once and remembered. */
export async function botUsername(env: Env): Promise<string> {
  if (env.BOT_USERNAME) return env.BOT_USERNAME;
  if (!cachedUsername) {
    const res = (await (await botApi(env, "getMe", {})).json()) as { result?: { username?: string } };
    cachedUsername = res.result?.username;
  }
  return cachedUsername ?? "";
}
