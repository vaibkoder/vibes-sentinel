import type { Answer, Answers, Condition, Option, OptionDef, Question, Survey, SurveyStatus } from "./types";

export function normOptions(options: OptionDef[]): Option[] {
  return options.map((o) => (typeof o === "string" ? { value: o, label: o } : o));
}

function matches(cond: Condition, answer: Answer | undefined): boolean {
  if (answer === undefined) return false;
  const values = Array.isArray(answer) ? answer : [answer];
  const has = (x: string | number) => values.some((v) => String(v) === String(x));
  if (cond.equals !== undefined && !has(cond.equals)) return false;
  if (cond.in && !cond.in.some(has)) return false;
  if (cond.notIn && cond.notIn.some(has)) return false;
  return true;
}

/**
 * A question shows when its conditions match. With `shown`, a condition only counts if the question it
 * points at is itself on show, so changing an early answer also hides the follow-ups of follow-ups.
 */
export function isVisible(q: Question, answers: Answers, shown?: Set<string>): boolean {
  const conditions = q.showIf ? [q.showIf].flat() : [];
  return conditions.every((c) => (!shown || shown.has(c.question)) && matches(c, answers[c.question]));
}

export function visibleQuestions(survey: Survey, answers: Answers): Question[] {
  const shown = new Set<string>();
  return survey.questions.filter((q) => isVisible(q, answers, shown) && shown.add(q.id));
}

/** Groups questions into screens: each question starts one, and its follow-ups join it. */
export function toScreens(questions: Question[]): Question[][] {
  const screens: Question[][] = [];
  for (const q of questions) {
    if (q.followUp && screens.length) screens[screens.length - 1].push(q);
    else screens.push([q]);
  }
  return screens;
}

/** The questions everyone is asked, not counting follow-ups. What "N questions" means. */
export const mainQuestions = (survey: Survey) => survey.questions.filter((q) => !q.followUp);

export function decimalsOf(step: number): number {
  const s = String(step);
  return s.includes(".") ? s.split(".")[1].length : 0;
}

export function snap(value: number, min: number, max: number, step: number): number {
  const snapped = Math.round((value - min) / step) * step + min;
  return Number(Math.min(max, Math.max(min, snapped)).toFixed(decimalsOf(step)));
}

/** Returns the cleaned answer, or undefined if the raw value isn't a valid answer to q. */
export function cleanAnswer(q: Question, raw: unknown): Answer | undefined {
  switch (q.type) {
    case "single": {
      const values = normOptions(q.options).map((o) => o.value);
      return typeof raw === "string" && values.includes(raw) ? raw : undefined;
    }
    case "multi": {
      if (!Array.isArray(raw)) return undefined;
      const values = normOptions(q.options).map((o) => o.value);
      const picked = [...new Set(raw)].filter((v): v is string => typeof v === "string" && values.includes(v));
      if (picked.length === 0 || picked.length !== raw.length) return undefined;
      if (q.max && picked.length > q.max) return undefined;
      return picked;
    }
    case "scale": {
      return typeof raw === "number" && Number.isInteger(raw) && raw >= q.min && raw <= q.max ? raw : undefined;
    }
    case "slider": {
      if (typeof raw !== "number" || !Number.isFinite(raw) || raw < q.min || raw > q.max) return undefined;
      return snap(raw, q.min, q.max, q.step ?? 1);
    }
    case "ranking": {
      if (!Array.isArray(raw)) return undefined;
      const values = normOptions(q.options).map((o) => o.value);
      const ok = raw.length === values.length && values.every((v) => raw.includes(v));
      return ok ? (raw as string[]) : undefined;
    }
    case "text": {
      if (typeof raw !== "string") return undefined;
      const t = raw.trim().slice(0, q.maxLength ?? 2000);
      return t.length ? t : undefined;
    }
  }
}

/**
 * Drops saved answers that no longer fit their question, because the survey changed after they were saved
 * (a pick-one became a tick-list, an option was renamed). Text keeps whatever was typed, half-finished or not.
 */
export function keepFittingAnswers(survey: Survey, answers: Answers): Answers {
  const kept: Answers = {};
  for (const q of survey.questions) {
    const v = answers[q.id];
    if (v !== undefined && (q.type === "text" ? typeof v === "string" : cleanAnswer(q, v) !== undefined)) kept[q.id] = v;
  }
  return kept;
}

export function isAnswered(q: Question, value: Answer | undefined): boolean {
  return cleanAnswer(q, value) !== undefined;
}

/** Keeps only valid answers to visible questions, and checks every required visible question is answered. */
export function sanitizeAnswers(
  survey: Survey,
  raw: Record<string, unknown>,
): { ok: true; answers: Answers } | { ok: false; error: string } {
  const answers: Answers = {};
  for (const q of survey.questions) {
    if (!isVisible(q, answers)) continue;
    const value = cleanAnswer(q, raw[q.id]);
    if (value !== undefined) answers[q.id] = value;
    else if (!q.optional) return { ok: false, error: `missing_${q.id}` };
  }
  return { ok: true, answers };
}

export function surveyStatus(survey: Survey, now = Date.now()): SurveyStatus {
  if (survey.opensAt && now < Date.parse(survey.opensAt)) return "upcoming";
  if (survey.closesAt && now > Date.parse(survey.closesAt)) return "closed";
  return "open";
}

export function estimateMinutes(survey: Survey): number {
  // Follow-ups are one quick tap, and most people only see some of them.
  const seconds = survey.questions.reduce((s, q) => s + (q.followUp ? 3 : q.type === "text" ? 35 : q.type === "ranking" ? 20 : 9), 0);
  return Math.max(1, Math.round(seconds / 60));
}
