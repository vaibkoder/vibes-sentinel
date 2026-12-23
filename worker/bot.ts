// Minimal bot: /start opens the app in a private chat; admins can /post a survey (or its results)
// to the group.

import { estimateMinutes, mainQuestions } from "../shared/logic";
import { getSurvey, surveys } from "../shared/surveys";
import type { Env } from "./env";
import { botApi, botUsername } from "./telegram";

interface Message {
  message_id: number;
  text?: string;
  chat: { id: number; type: string };
  from?: { id: number };
}

export async function handleBot(req: Request, env: Env): Promise<Response> {
  // Without the secret anyone could post a fake update claiming to be an admin, so it's required.
  if (!env.BOT_WEBHOOK_SECRET || req.headers.get("X-Telegram-Bot-Api-Secret-Token") !== env.BOT_WEBHOOK_SECRET) {
    return new Response("unauthorized", { status: 401 });
  }
  const update = (await req.json()) as { message?: Message };
  const msg = update.message;
  if (!msg?.text) return new Response("ok");

  const [rawCmd, arg] = msg.text.trim().split(/\s+/);
  const cmd = rawCmd.split("@")[0];
  const admins = (env.ADMIN_USER_IDS ?? "").split(",").map((s) => s.trim()).filter(Boolean);
  const isAdmin = !!msg.from && admins.includes(String(msg.from.id));
  const username = await botUsername(env);
  const appLink = (startParam: string) => `https://t.me/${username}/${env.MINI_APP_NAME}?startapp=${startParam}`;

  if (cmd === "/start" && msg.chat.type === "private") {
    await botApi(env, "sendMessage", {
      chat_id: msg.chat.id,
      text: "Tap below to open the surveys.",
      reply_markup: { inline_keyboard: [[{ text: "Open surveys", web_app: { url: new URL(req.url).origin } }]] },
    });
  } else if (cmd === "/id") {
    // Handy during setup: your id goes in ADMIN_USER_IDS, a group's id in GROUP_CHAT_ID.
    const lines = [`Your id: <code>${msg.from?.id}</code>`];
    if (msg.chat.type !== "private") lines.push(`This chat: <code>${msg.chat.id}</code>`);
    await botApi(env, "sendMessage", { chat_id: msg.chat.id, text: lines.join("\n"), parse_mode: "HTML" });
  } else if ((cmd === "/post" || cmd === "/results") && isAdmin) {
    // With more than one survey, say which: posting the wrong one to the group is hard to take back.
    const survey = arg ? getSurvey(arg) : surveys.length === 1 ? surveys[0] : undefined;
    if (!survey) {
      await botApi(env, "sendMessage", { chat_id: msg.chat.id, text: `${arg ? "Unknown survey." : `Which survey? Send ${cmd} followed by its id.`} Available: ${surveys.map((s) => s.id).join(", ")}` });
      return new Response("ok");
    }
    const target = env.GROUP_CHAT_ID || msg.chat.id;
    if (cmd === "/post") {
      const text = [
        `<b>${escape(survey.title)}</b>`,
        survey.subtitle ? escape(survey.subtitle) : "",
        "",
        `${mainQuestions(survey).length} questions, about ${estimateMinutes(survey)} min. Answers are anonymous.`,
      ].filter((l, i, a) => l || a[i - 1]).join("\n");
      await botApi(env, "sendMessage", {
        chat_id: target,
        text,
        parse_mode: "HTML",
        reply_markup: { inline_keyboard: [[{ text: "Take the survey", url: appLink(survey.id) }]] },
      });
    } else {
      await botApi(env, "sendMessage", {
        chat_id: target,
        text: `Results so far for <b>${escape(survey.title)}</b>`,
        parse_mode: "HTML",
        reply_markup: { inline_keyboard: [[{ text: "See results", url: appLink(`r-${survey.id}`) }]] },
      });
    }
  }
  return new Response("ok");
}

/**
 * Points the bot at this deployment: webhook, the menu button that opens the app, and the command list.
 * Safe to call any time; it only ever re-applies the same settings, so it needs no password.
 */
export async function setupBot(req: Request, env: Env): Promise<Response> {
  const origin = new URL(req.url).origin;
  const call = async (method: string, payload: unknown) => ((await (await botApi(env, method, payload)).json()) as { ok: boolean; description?: string }).ok;
  const result = {
    bot: await botUsername(env),
    webhook: await call("setWebhook", { url: `${origin}/bot/webhook`, secret_token: env.BOT_WEBHOOK_SECRET, allowed_updates: ["message"] }),
    menuButton: await call("setChatMenuButton", { menu_button: { type: "web_app", text: "Surveys", web_app: { url: origin } } }),
    commands: await call("setMyCommands", { commands: [{ command: "start", description: "Open the surveys" }] }),
  };
  return new Response(JSON.stringify(result, null, 2), { headers: { "content-type": "application/json" } });
}

function escape(s: string): string {
  return s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
}
