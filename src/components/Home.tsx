import { motion } from "motion/react";
import type { ListResponse, SurveySummary } from "../../shared/types";
import { getJSON } from "../lib/storage";
import { haptic } from "../lib/telegram";
import { ArrowRight, Chart } from "./Icons";

function greeting() {
  const h = new Date().getHours();
  return h < 12 && h >= 5 ? "Good morning" : h >= 12 && h < 18 ? "Good afternoon" : "Good evening";
}

function closesLabel(iso?: string) {
  if (!iso) return null;
  const days = Math.ceil((Date.parse(iso) - Date.now()) / 86_400_000);
  if (days <= 0) return "Closes today";
  if (days === 1) return "Closes tomorrow";
  if (days <= 14) return `${days} days left`;
  return `Closes ${new Date(iso).toLocaleDateString(undefined, { day: "numeric", month: "short" })}`;
}

function StatusChip({ s, answered }: { s: SurveySummary; answered: boolean }) {
  if (answered) return <span className="chip done">Answered</span>;
  if (s.status === "open")
    return (
      <span className="chip live">
        <span className="dot pulse" /> Open
      </span>
    );
  if (s.status === "upcoming") return <span className="chip">Opens soon</span>;
  return <span className="chip">Closed</span>;
}

export const isAnswered = (s: SurveySummary) => s.issued || !!getJSON(`done:${s.id}`);

function SurveyCard({ s, mode, onOpen }: { s: SurveySummary; mode: "take" | "results"; onOpen: () => void }) {
  const answered = isAnswered(s);
  const muted = mode === "take" && (answered || s.status !== "open");
  return (
    <motion.button
      className={`card ${muted ? "muted" : ""}`}
      whileTap={{ scale: 0.982 }}
      onClick={() => {
        haptic.tap("soft");
        onOpen();
      }}
    >
      <div className="card-top">
        {mode === "take" ? (
          <StatusChip s={s} answered={answered} />
        ) : (
          <span className={`chip ${s.status === "open" ? "live" : ""}`}>
            {s.status === "open" ? <span className="dot pulse" /> : <Chart size={13} />} {s.status === "open" ? "Still open" : "Closed"}
          </span>
        )}
        <span style={{ fontSize: 13, color: "var(--text-3)" }}>{s.status === "open" ? closesLabel(s.closesAt) : null}</span>
      </div>
      <h3 className="card-title">{s.title}</h3>
      {s.subtitle && <p className="card-sub">{s.subtitle}</p>}
      <div className="card-foot">
        <span className="tabular">
          {mode === "take" ? (
            `${s.questionCount} questions · about ${s.minutes} min`
          ) : (
            <>
              {s.responses} {s.responses === 1 ? "response" : "responses"}
            </>
          )}
        </span>
        <span className="card-arrow">
          <ArrowRight />
        </span>
      </div>
    </motion.button>
  );
}

export function Home({ data, onOpen }: { data: ListResponse; onOpen: (id: string) => void }) {
  const open = data.surveys.filter((s) => s.status === "open" && !isAnswered(s)).length;
  return (
    <main className="page">
      <h1 className="display">
        {greeting()}.
      </h1>
      <p className="section-title">{open ? `${open} ${open === 1 ? "survey" : "surveys"} to answer` : "Nothing to answer right now"}</p>
      <div className="stack">
        {data.surveys.map((s) => (
          <SurveyCard key={s.id} s={s} mode="take" onOpen={() => onOpen(s.id)} />
        ))}
        {!data.surveys.length && <p className="empty">No surveys yet.</p>}
      </div>
    </main>
  );
}

export function ResultsList({ data, onOpen }: { data: ListResponse; onOpen: (id: string) => void }) {
  const total = data.surveys.reduce((n, s) => n + s.responses, 0);
  return (
    <main className="page">
      <h1 className="display">
        Results
        <br />
        <span className="soft">
          Updated as people answer.
        </span>
      </h1>
      <p className="section-title">
        {total} {total === 1 ? "response" : "responses"} so far
      </p>
      <div className="stack">
        {data.surveys
          .filter((s) => s.status !== "upcoming")
          .map((s) => (
            <SurveyCard key={s.id} s={s} mode="results" onOpen={() => onOpen(s.id)} />
          ))}
      </div>
    </main>
  );
}
