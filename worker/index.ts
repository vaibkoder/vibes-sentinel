import { fromB64, toB64, toHex } from "../shared/encoding";
import { estimateMinutes, mainQuestions, sanitizeAnswers, surveyStatus } from "../shared/logic";
import { getSurvey, surveys } from "../shared/surveys";
import type { Answers, ListResponse, Meta, OpenSurveyDetail, ResultsResponse, Survey, SurveyDetail, SubmitPayload } from "../shared/types";
import { handleBot, setupBot } from "./bot";
import type { Env } from "./env";
import { aggregate } from "./results";
import { botUsername, isMember, verifyInitData, type TgUser } from "./telegram";
import { blindSign, getKeys, verifyToken } from "./tokens";

// Two tables that never reference each other:
//   issuances — which members have received a (blind) token. Knows who, never what.
//   responses — answers keyed by a hash of the unblinded token. Knows what, never who.
// WITHOUT ROWID means neither table keeps an insertion order to line up against the other,
// and responses only store the day they arrived.
const SCHEMA = [
  `CREATE TABLE IF NOT EXISTS survey_keys (survey_id TEXT PRIMARY KEY, public_spki TEXT NOT NULL, private_pkcs8 TEXT NOT NULL) WITHOUT ROWID`,
  `CREATE TABLE IF NOT EXISTS issuances (survey_id TEXT NOT NULL, member TEXT NOT NULL, blinded_msg TEXT NOT NULL, blind_sig TEXT NOT NULL, PRIMARY KEY (survey_id, member)) WITHOUT ROWID`,
  `CREATE TABLE IF NOT EXISTS responses (survey_id TEXT NOT NULL, token_hash TEXT NOT NULL, answers TEXT NOT NULL, day TEXT NOT NULL, PRIMARY KEY (survey_id, token_hash)) WITHOUT ROWID`,
  // Answers from the shared link: unverified, so kept in their own table and never mixed into the group's results.
  `CREATE TABLE IF NOT EXISTS open_responses (survey_id TEXT NOT NULL, id TEXT NOT NULL, answers TEXT NOT NULL, day TEXT NOT NULL, PRIMARY KEY (survey_id, id)) WITHOUT ROWID`,
];

let schemaReady: Promise<unknown> | null = null;
const ensureSchema = (env: Env) => (schemaReady ??= env.DB.batch(SCHEMA.map((s) => env.DB.prepare(s))));

const json = (data: unknown, status = 200) =>
  new Response(JSON.stringify(data), { status, headers: { "content-type": "application/json", "cache-control": "no-store" } });

const fail = (error: string, status: number) => json({ error }, status);

async function sha256Hex(data: string | Uint8Array<ArrayBuffer>): Promise<string> {
  const bytes = typeof data === "string" ? new TextEncoder().encode(data) : data;
  return toHex(await crypto.subtle.digest("SHA-256", bytes));
}

/** Stable pseudonym for a member, so issuances never hold a raw Telegram id. */
const memberKey = (env: Env, userId: number) => sha256Hex(`${env.ID_SALT}:${userId}`);

async function authenticate(req: Request, env: Env): Promise<TgUser | Response> {
  const initData = req.headers.get("X-Init-Data") ?? "";
  if (env.DEV_MODE === "1" && initData.startsWith("dev:")) {
    return { id: Number(initData.slice(4)) || 1 };
  }
  const user = await verifyInitData(initData, env.BOT_TOKEN);
  if (!user) return fail("unauthorized", 401);
  if (!(await isMember(env, user.id))) return fail("not_member", 403);
  return user;
}

const meta = async (env: Env): Promise<Meta> => ({ repoUrl: env.REPO_URL ?? "", botUsername: await botUsername(env), appName: env.MINI_APP_NAME ?? "" });

type ResponseTable = "responses" | "open_responses";

async function responseCount(env: Env, surveyId: string, table: ResponseTable = "responses"): Promise<number> {
  const row = await env.DB.prepare(`SELECT COUNT(*) AS n FROM ${table} WHERE survey_id = ?`).bind(surveyId).first<{ n: number }>();
  return row?.n ?? 0;
}

async function results(env: Env, survey: Survey, table: ResponseTable): Promise<ResultsResponse> {
  const status = surveyStatus(survey);
  if (survey.results === "after_close" && status !== "closed") {
    return { hidden: true, closesAt: survey.closesAt, responses: await responseCount(env, survey.id, table) };
  }
  const rows = await env.DB.prepare(`SELECT answers FROM ${table} WHERE survey_id = ?`).bind(survey.id).all<{ answers: string }>();
  const answers = rows.results.map((r) => JSON.parse(r.answers) as Answers);
  return {
    hidden: false,
    survey: { id: survey.id, title: survey.title, subtitle: survey.subtitle },
    status,
    responses: answers.length,
    questions: aggregate(survey, answers),
  };
}

/** The shared link: no sign-in and no token, so one response per person is on the honour system. */
async function handleOpen(req: Request, env: Env, id: string, action?: string): Promise<Response> {
  const survey = getSurvey(id);
  if (!survey) return fail("not_found", 404);
  const status = surveyStatus(survey);

  if (req.method === "GET" && !action) {
    const body: OpenSurveyDetail = { meta: await meta(env), survey, status, responses: await responseCount(env, survey.id, "open_responses") };
    return json(body);
  }
  if (req.method === "POST" && action === "responses") {
    if (status !== "open") return fail("closed", 410);
    const body = (await req.json().catch(() => null)) as { answers?: Record<string, unknown> } | null;
    if (!body?.answers) return fail("bad_request", 400);
    const clean = sanitizeAnswers(survey, body.answers);
    if (!clean.ok) return fail(clean.error, 400);
    await env.DB.prepare("INSERT INTO open_responses (survey_id, id, answers, day) VALUES (?, ?, ?, ?)")
      .bind(survey.id, crypto.randomUUID(), JSON.stringify(clean.answers), new Date().toISOString().slice(0, 10))
      .run();
    return json({ ok: true });
  }
  if (req.method === "GET" && action === "results") return json(await results(env, survey, "open_responses"));
  return fail("not_found", 404);
}

async function handleApi(req: Request, env: Env, path: string): Promise<Response> {
  // Never run with missing secrets: an empty BOT_TOKEN would make sign-in forgeable.
  if (!env.BOT_TOKEN || !env.ID_SALT) return fail("not_configured", 500);
  await ensureSchema(env);
  const [, , resource, id, action] = path.split("/"); // /api/surveys/:id/:action, /api/open/:id/:action

  if (resource === "open" && id) return handleOpen(req, env, id, action);
  if (resource !== "surveys") return fail("not_found", 404);

  // Submitting answers is deliberately unauthenticated: the only credential is the blind-signed token.
  if (req.method === "POST" && action === "responses") {
    const survey = getSurvey(id);
    if (!survey) return fail("not_found", 404);
    if (surveyStatus(survey) !== "open") return fail("closed", 410);

    const body = (await req.json().catch(() => null)) as SubmitPayload | null;
    if (!body?.token || !body.signature || !body.answers) return fail("bad_request", 400);
    const message = fromB64(body.token);
    const keys = await getKeys(env, survey.id);
    if (!(await verifyToken(keys, message, fromB64(body.signature)))) return fail("invalid_token", 403);

    const clean = sanitizeAnswers(survey, body.answers as Record<string, unknown>);
    if (!clean.ok) return fail(clean.error, 400);

    try {
      await env.DB.prepare("INSERT INTO responses (survey_id, token_hash, answers, day) VALUES (?, ?, ?, ?)")
        .bind(survey.id, await sha256Hex(message), JSON.stringify(clean.answers), new Date().toISOString().slice(0, 10))
        .run();
    } catch (e) {
      if (String(e).includes("UNIQUE")) return fail("already_submitted", 409);
      throw e;
    }
    return json({ ok: true });
  }

  const user = await authenticate(req, env);
  if (user instanceof Response) return user;
  const member = await memberKey(env, user.id);

  if (req.method === "GET" && !id) {
    const issued = await env.DB.prepare("SELECT survey_id FROM issuances WHERE member = ?").bind(member).all<{ survey_id: string }>();
    const counts = await env.DB.prepare("SELECT survey_id, COUNT(*) AS n FROM responses GROUP BY survey_id").all<{ survey_id: string; n: number }>();
    const issuedSet = new Set(issued.results.map((r) => r.survey_id));
    const countOf = new Map(counts.results.map((r) => [r.survey_id, r.n]));
    const body: ListResponse = {
      meta: await meta(env),
      surveys: surveys.map((s) => ({
        id: s.id,
        title: s.title,
        subtitle: s.subtitle,
        questionCount: mainQuestions(s).length,
        minutes: estimateMinutes(s),
        status: surveyStatus(s),
        closesAt: s.closesAt,
        issued: issuedSet.has(s.id),
        responses: countOf.get(s.id) ?? 0,
      })),
    };
    return json(body);
  }

  const survey = getSurvey(id);
  if (!survey) return fail("not_found", 404);
  const status = surveyStatus(survey);

  if (req.method === "GET" && !action) {
    const keys = await getKeys(env, survey.id);
    const issued = await env.DB.prepare("SELECT 1 FROM issuances WHERE survey_id = ? AND member = ?").bind(survey.id, member).first();
    const body: SurveyDetail = {
      meta: await meta(env),
      survey,
      status,
      publicKey: keys.publicSpki,
      fingerprint: keys.fingerprint,
      issued: !!issued,
      responses: await responseCount(env, survey.id),
    };
    return json(body);
  }

  // One token per member per survey.
  if (req.method === "POST" && action === "token") {
    if (status !== "open") return fail("closed", 410);
    const body = (await req.json().catch(() => null)) as { blindedMsg?: string } | null;
    if (!body?.blindedMsg) return fail("bad_request", 400);
    const blinded = fromB64(body.blindedMsg);
    if (blinded.length !== 256) return fail("bad_request", 400);

    const existing = await env.DB.prepare("SELECT blinded_msg, blind_sig FROM issuances WHERE survey_id = ? AND member = ?")
      .bind(survey.id, member)
      .first<{ blinded_msg: string; blind_sig: string }>();
    // Retrying the same blinded message (e.g. after a dropped connection) returns the same signature.
    if (existing) return existing.blinded_msg === body.blindedMsg ? json({ blindSig: existing.blind_sig }) : fail("already_issued", 409);

    const keys = await getKeys(env, survey.id);
    const blindSig = toB64(await blindSign(keys, blinded));
    const inserted = await env.DB.prepare("INSERT OR IGNORE INTO issuances (survey_id, member, blinded_msg, blind_sig) VALUES (?, ?, ?, ?)")
      .bind(survey.id, member, body.blindedMsg, blindSig)
      .run();
    if (!inserted.meta.changes) return fail("already_issued", 409);
    return json({ blindSig });
  }

  if (req.method === "GET" && action === "results") return json(await results(env, survey, "responses"));

  return fail("not_found", 404);
}

export default {
  async fetch(req: Request, env: Env): Promise<Response> {
    const url = new URL(req.url);
    try {
      if (url.pathname.startsWith("/api/")) return await handleApi(req, env, url.pathname);
      if (url.pathname === "/bot/webhook" && req.method === "POST") return await handleBot(req, env);
      if (url.pathname === "/bot/setup" && req.method === "POST") return await setupBot(req, env);
      return env.ASSETS.fetch(req);
    } catch (e) {
      console.error(e);
      return fail("server_error", 500);
    }
  },
} satisfies ExportedHandler<Env>;
