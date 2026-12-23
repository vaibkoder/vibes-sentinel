// Survey definitions live as JSON files in /surveys. These types describe that JSON.

export type OptionDef =
  | string
  | {
      value: string;
      label: string;
      /** Selecting this option clears all others (e.g. "None of these"). Multi only. */
      exclusive?: boolean;
    };

export interface Option {
  value: string;
  label: string;
  exclusive?: boolean;
}

/**
 * Show a question only when an earlier answer matches. Works for single and multi answers.
 * With no equals/in/notIn, it matches any answer, so the question shows once that one is answered.
 */
export interface Condition {
  question: string;
  equals?: string | number;
  in?: Array<string | number>;
  notIn?: Array<string | number>;
}

interface BaseQuestion {
  id: string;
  title: string;
  description?: string;
  optional?: boolean;
  /** A list means every condition must match. */
  showIf?: Condition | Condition[];
  /**
   * Slides in under the question before it, on the same screen, instead of getting a screen of its own.
   * Use with showIf, so it appears once the earlier question is answered the right way.
   */
  followUp?: boolean;
}

export interface SingleQuestion extends BaseQuestion {
  type: "single";
  options: OptionDef[];
}

export interface MultiQuestion extends BaseQuestion {
  type: "multi";
  options: OptionDef[];
  max?: number;
}

export interface ScaleQuestion extends BaseQuestion {
  type: "scale";
  min: number;
  max: number;
  minLabel?: string;
  maxLabel?: string;
}

export interface SliderQuestion extends BaseQuestion {
  type: "slider";
  min: number;
  max: number;
  step?: number;
  default?: number;
  /** Where the track first ends. Holding against it opens the rest of the range, up to max. */
  softMax?: number;
  prefix?: string;
  suffix?: string;
}

export interface RankingQuestion extends BaseQuestion {
  type: "ranking";
  options: OptionDef[];
}

export interface TextQuestion extends BaseQuestion {
  type: "text";
  placeholder?: string;
  maxLength?: number;
}

export type Question =
  | SingleQuestion
  | MultiQuestion
  | ScaleQuestion
  | SliderQuestion
  | RankingQuestion
  | TextQuestion;

export type Answer = string | string[] | number;
export type Answers = Record<string, Answer>;

export interface Survey {
  id: string;
  title: string;
  subtitle?: string;
  description?: string;
  opensAt?: string;
  closesAt?: string;
  /** "live" (default): anyone in the app can watch results come in. "after_close": hidden until closesAt. */
  results?: "live" | "after_close";
  questions: Question[];
  /** Extra links on the thank-you screen, after "Share the survey". Rows with no url are hidden. */
  links?: SurveyLink[];
}

export interface SurveyLink {
  title: string;
  body?: string;
  url: string;
  icon?: "read" | "chart";
}

export type SurveyStatus = "upcoming" | "open" | "closed";

// ---- API shapes ----

export interface Meta {
  repoUrl: string;
  botUsername: string;
  appName: string;
}

export interface SurveySummary {
  id: string;
  title: string;
  subtitle?: string;
  questionCount: number;
  minutes: number;
  status: SurveyStatus;
  closesAt?: string;
  issued: boolean;
  responses: number;
}

export interface ListResponse {
  meta: Meta;
  surveys: SurveySummary[];
}

export interface SurveyDetail {
  meta: Meta;
  survey: Survey;
  status: SurveyStatus;
  publicKey: string;
  fingerprint: string;
  issued: boolean;
  responses: number;
}

export interface SubmitPayload {
  token: string;
  signature: string;
  answers: Answers;
}

/** Results come in two tiers that are never combined. */
export type Tier = "group" | "open";

/** The shared-link version of a survey: anyone with the link, no sign-in, honour system. */
export interface OpenSurveyDetail {
  meta: Meta;
  survey: Survey;
  status: SurveyStatus;
  responses: number;
}

export type QuestionResult =
  | { id: string; type: "single" | "multi"; title: string; answered: number; options: { value: string; label: string; count: number }[] }
  | { id: string; type: "scale"; title: string; answered: number; min: number; max: number; minLabel?: string; maxLabel?: string; counts: number[]; mean: number }
  | { id: string; type: "slider"; title: string; answered: number; prefix?: string; suffix?: string; step: number; median: number; mean: number; low: number; high: number; buckets: { from: number; to: number; count: number }[] }
  | { id: string; type: "ranking"; title: string; answered: number; options: { value: string; label: string; avgRank: number; firsts: number }[] }
  | { id: string; type: "text"; title: string; answered: number; texts: string[] };

export type ResultsResponse =
  | { hidden: true; closesAt?: string; responses: number }
  | { hidden: false; survey: Pick<Survey, "id" | "title" | "subtitle">; status: SurveyStatus; responses: number; questions: QuestionResult[] };
