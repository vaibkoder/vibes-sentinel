import type { Answers, ListResponse, OpenSurveyDetail, ResultsResponse, SubmitPayload, SurveyDetail, Tier } from "../../shared/types";
import { tg } from "./telegram";

export class ApiError extends Error {
  constructor(public status: number, public code: string) {
    super(code);
  }
}

// In local dev outside Telegram, ?dev=2 lets you act as a different member.
const devUser = () => new URLSearchParams(location.search).get("dev") ?? "1";
const initData = () => tg?.initData || (import.meta.env.DEV ? `dev:${devUser()}` : "");

async function request<T>(path: string, init: { method?: string; body?: unknown; identify?: boolean } = {}): Promise<T> {
  const headers: Record<string, string> = { "content-type": "application/json" };
  if (init.identify !== false) headers["X-Init-Data"] = initData();
  const res = await fetch(path, {
    method: init.method ?? "GET",
    headers,
    body: init.body === undefined ? undefined : JSON.stringify(init.body),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new ApiError(res.status, (data as { error?: string }).error ?? "error");
  return data as T;
}

export const api = {
  list: () => request<ListResponse>("/api/surveys"),
  survey: (id: string) => request<SurveyDetail>(`/api/surveys/${id}`),
  token: (id: string, blindedMsg: string) => request<{ blindSig: string }>(`/api/surveys/${id}/token`, { method: "POST", body: { blindedMsg } }),
  /** Sent without any Telegram identity — only the blind-signed token. */
  submit: (id: string, payload: SubmitPayload) => request<{ ok: true }>(`/api/surveys/${id}/responses`, { method: "POST", body: payload, identify: false }),
  results: (id: string, tier: Tier = "group") =>
    tier === "group" ? request<ResultsResponse>(`/api/surveys/${id}/results`) : request<ResultsResponse>(`/api/open/${id}/results`, { identify: false }),
  /** The shared link: works in any browser and sends no identity at all. */
  open: {
    survey: (id: string) => request<OpenSurveyDetail>(`/api/open/${id}`, { identify: false }),
    submit: (id: string, answers: Answers) => request<{ ok: true }>(`/api/open/${id}/responses`, { method: "POST", body: { answers }, identify: false }),
  },
};

/** The same link for everyone, so a shared link can't be traced back to whoever shared it. */
export const shareLink = (id: string) => `${location.origin}/s/${id}`;

/** /s/<id> opens the shared-link version of a survey. */
export const openSurveyId = location.pathname.match(/^\/s\/([\w-]+)\/?$/)?.[1];
