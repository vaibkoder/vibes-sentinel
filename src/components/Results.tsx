import { AnimatePresence, motion, useInView } from "motion/react";
import { useEffect, useRef, useState } from "react";
import { decimalsOf } from "../../shared/logic";
import type { QuestionResult, ResultsResponse, Tier } from "../../shared/types";
import { ApiError, api } from "../lib/api";
import { haptic, useBackButton } from "../lib/telegram";
import { Lock } from "./Icons";
import { Message } from "./SurveyFlow";
import { AnimatedNumber, ease, formatNumber, screen, softSpring } from "./ui";

const pct = (n: number, total: number) => (total ? Math.round((n / total) * 100) : 0);

const TIER_LABEL: Record<Tier, string> = { group: "Group", open: "Shared link" };
const TIER_NOTE: Record<Tier, string> = {
  group: "Group members only, one answer each.",
  open: "Anyone with the link could answer these, and nothing stops someone answering twice. Treat them as a rough guide.",
};

/** Each tier is fetched and shown on its own; the two are never added together. */
export function ResultsView({ id, tiers = ["group", "open"], onExit }: { id: string; tiers?: Tier[]; onExit: () => void }) {
  const [tier, setTier] = useState<Tier>(tiers[0]);
  const [byTier, setByTier] = useState<Partial<Record<Tier, ResultsResponse>>>({});
  const [error, setError] = useState<string | null>(null);
  const data = byTier[tier];
  useBackButton(onExit);

  useEffect(() => {
    // Fetch every tier up front so switching between them is instant.
    for (const t of tiers) {
      api.results(id, t).then(
        (r) => setByTier((b) => ({ ...b, [t]: r })),
        (e) => setError(e instanceof ApiError ? e.code : "network"),
      );
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id]);

  if (error) return <Message title="Couldn’t load results" body="Check your connection and try again." action="Back" onAction={onExit} />;
  if (!data)
    return (
      <motion.main className="page centered" {...screen}>
        <span className="spinner delayed" style={{ color: "var(--text-3)" }} />
      </motion.main>
    );

  if (data.hidden) {
    const when = data.closesAt ? new Date(data.closesAt).toLocaleDateString(undefined, { day: "numeric", month: "long" }) : "the survey closes";
    return <Message title="Results aren’t out yet" body={`Everyone can see them from ${when}. ${data.responses} ${data.responses === 1 ? "person has" : "people have"} answered so far.`} action="Back" onAction={onExit} />;
  }

  return (
    <motion.main className="page" {...screen}>
      <span className={`chip ${data.status === "open" ? "live" : ""}`}>
        {data.status === "open" ? (
          <>
            <span className="dot pulse" /> Still open
          </>
        ) : (
          <>
            <Lock size={13} /> Closed
          </>
        )}
      </span>
      <h1 className="display" style={{ marginTop: 22, fontSize: "clamp(30px, 8.4vw, 38px)" }}>
        {data.survey.title}
      </h1>
      {tiers.length > 1 && (
        <div className="seg" role="tablist">
          {tiers.map((t) => (
            <button
              key={t}
              role="tab"
              aria-selected={t === tier}
              className={`seg-btn ${t === tier ? "on" : ""}`}
              onClick={() => {
                if (t === tier) return;
                haptic.select();
                setTier(t);
              }}
            >
              {t === tier && <motion.span layoutId="seg-pill" className="seg-pill" transition={{ type: "spring", stiffness: 420, damping: 40 }} />}
              <span>{TIER_LABEL[t]}</span>
            </button>
          ))}
        </div>
      )}

      <AnimatePresence mode="wait" initial={false}>
        <motion.div key={tier} initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={{ duration: 0.18, ease }}>
          <div className="stat">
            <AnimatedNumber className="stat-num tabular" value={data.responses} from={0} />
            <span className="stat-label">{data.responses === 1 ? "response" : "responses"}</span>
          </div>
          <p className="tier-note">{TIER_NOTE[tier]}</p>

          {data.responses === 0 ? (
            <p className="empty">No responses yet. Results show up here as people answer.</p>
          ) : (
            <div className="stack" style={{ marginTop: 32 }}>
              {data.questions.map((q) => (
                <ResultCard key={q.id} r={q} />
              ))}
            </div>
          )}
        </motion.div>
      </AnimatePresence>
    </motion.main>
  );
}

function ResultCard({ r }: { r: QuestionResult }) {
  return (
    <motion.section
      className="r-card"
      initial={{ opacity: 0 }}
      whileInView={{ opacity: 1 }}
      viewport={{ once: true, margin: "-30px" }}
      transition={{ duration: 0.5, ease }}
    >
      <h3 className="r-title">{r.title}</h3>
      <p className="r-sub tabular">{r.answered} answered</p>
      {r.answered > 0 && <Body r={r} />}
    </motion.section>
  );
}

function Body({ r }: { r: QuestionResult }) {
  switch (r.type) {
    case "single":
    case "multi":
      return <Bars r={r} />;
    case "scale":
      return <ScaleChart r={r} />;
    case "slider":
      return <SliderChart r={r} />;
    case "ranking":
      return <RankChart r={r} />;
    case "text":
      return <Quotes texts={r.texts} />;
  }
}

function useSeen() {
  const ref = useRef<HTMLDivElement>(null);
  return [ref, useInView(ref, { once: true, margin: "-40px" })] as const;
}

function Bars({ r }: { r: Extract<QuestionResult, { type: "single" | "multi" }> }) {
  const [ref, seen] = useSeen();
  const sorted = [...r.options].sort((a, b) => b.count - a.count);
  const top = sorted[0]?.count ?? 0;
  return (
    <div className="bars" ref={ref}>
      {sorted.map((o, i) => {
        const p = pct(o.count, r.answered);
        return (
          <div key={o.value}>
            <div className="bar-head">
              <span className="lbl">{o.label}</span>
              <span className="pct tabular">
                <AnimatedNumber value={p} from={0} />%
              </span>
            </div>
            <div className="bar-track">
              <motion.div
                className={`bar-fill ${o.count === top && top > 0 ? "top" : ""}`}
                initial={{ scaleX: 0 }}
                animate={{ scaleX: seen ? p / 100 : 0 }}
                transition={{ ...softSpring, delay: i * 0.06 }}
              />
            </div>
          </div>
        );
      })}
      {r.type === "multi" && <p className="r-sub" style={{ marginTop: 0 }}>People could pick more than one.</p>}
    </div>
  );
}

function Columns({ counts, labels }: { counts: number[]; labels: string[] }) {
  const [ref, seen] = useSeen();
  const max = Math.max(1, ...counts);
  return (
    <div className="cols" ref={ref}>
      {counts.map((c, i) => (
        <div className="col" key={i}>
          <motion.div
            className={`col-bar ${c === max ? "top" : ""}`}
            style={{ height: `${(c / max) * 100}%` }}
            initial={{ scaleY: 0 }}
            animate={{ scaleY: seen ? 1 : 0 }}
            transition={{ ...softSpring, delay: i * 0.04 }}
          />
          <span className="col-label tabular">{labels[i]}</span>
        </div>
      ))}
    </div>
  );
}

function ScaleChart({ r }: { r: Extract<QuestionResult, { type: "scale" }> }) {
  return (
    <>
      <div className="big-figure tabular">
        <AnimatedNumber value={r.mean} decimals={1} from={0} />
        <span className="cap">average, on a {r.min} to {r.max} scale</span>
      </div>
      <Columns counts={r.counts} labels={r.counts.map((_, i) => String(r.min + i))} />
      {(r.minLabel || r.maxLabel) && (
        <div className="scale-labels">
          <span>{r.minLabel}</span>
          <span>{r.maxLabel}</span>
        </div>
      )}
    </>
  );
}

function SliderChart({ r }: { r: Extract<QuestionResult, { type: "slider" }> }) {
  const d = Math.max(decimalsOf(r.step), 1);
  const fmt = (n: number) => `${r.prefix ?? ""}${formatNumber(n, decimalsOf(r.step), true)}`;
  return (
    <>
      <div className="big-figure tabular">
        {r.prefix && <span className="affix">{r.prefix}</span>}
        <AnimatedNumber value={r.median} decimals={d} from={0} trim />
        {r.suffix && <span className="affix">{r.suffix}</span>}
        <span className="cap">median</span>
      </div>
      <Columns counts={r.buckets.map((b) => b.count)} labels={r.buckets.map(() => "")} />
      <div className="scale-labels tabular" style={{ marginTop: 4 }}>
        <span>{fmt(r.buckets[0].from)}</span>
        <span>
          Lowest {fmt(r.low)}, highest {fmt(r.high)}
        </span>
        <span>{fmt(r.buckets[r.buckets.length - 1].to)}</span>
      </div>
    </>
  );
}

function RankChart({ r }: { r: Extract<QuestionResult, { type: "ranking" }> }) {
  const [ref, seen] = useSeen();
  const n = r.options.length;
  return (
    <div className="bars" ref={ref}>
      {r.options.map((o, i) => {
        const strength = n > 1 ? (n - o.avgRank) / (n - 1) : 1;
        return (
          <div key={o.value}>
            <div className="rank-row" style={{ marginBottom: 8 }}>
              <span className="rank-badge tabular">{i + 1}</span>
              <span className="rr-label">{o.label}</span>
              <span className="rr-val tabular">average rank {o.avgRank.toFixed(1)}</span>
            </div>
            <div className="bar-track" style={{ height: 6 }}>
              <motion.div className={`bar-fill ${i === 0 ? "top" : ""}`} initial={{ scaleX: 0 }} animate={{ scaleX: seen ? Math.max(0.03, strength) : 0 }} transition={{ ...softSpring, delay: i * 0.06 }} />
            </div>
          </div>
        );
      })}
    </div>
  );
}

function Quotes({ texts }: { texts: string[] }) {
  const [all, setAll] = useState(false);
  const shown = all ? texts : texts.slice(0, 4);
  return (
    <div className="quotes">
      {shown.map((t, i) => (
        <motion.blockquote key={i} className="quote" initial={{ opacity: 0 }} whileInView={{ opacity: 1 }} viewport={{ once: true }} transition={{ duration: 0.4, ease }}>
          {t}
        </motion.blockquote>
      ))}
      {texts.length > 4 && !all && (
        <button className="btn-ghost" onClick={() => setAll(true)}>
          Show all {texts.length}
        </button>
      )}
    </div>
  );
}
