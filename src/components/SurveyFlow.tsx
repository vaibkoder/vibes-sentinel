import { AnimatePresence, motion } from "motion/react";
import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { isAnswered as answered, estimateMinutes, keepFittingAnswers, mainQuestions, sanitizeAnswers, toScreens, visibleQuestions } from "../../shared/logic";
import type { Answer, Answers, OpenSurveyDetail, Question, SurveyDetail, SurveyLink, Tier } from "../../shared/types";
import { ApiError, api, shareLink } from "../lib/api";
import { getJSON, remove, setJSON } from "../lib/storage";
import { shareOrCopy } from "../lib/share";
import { haptic, openLink, useBackButton } from "../lib/telegram";
import { forgetIfNotIssued, loadTokenState, obtainToken } from "../lib/token";
import { ArrowRight, Book, Chart, ChevronRight, Clock, External, List, Lock, Send, Shield } from "./Icons";
import { Multi, Single } from "./questions/Choice";
import { Ranking } from "./questions/Ranking";
import { Scale } from "./questions/Scale";
import { Slider } from "./questions/Slider";
import { Text } from "./questions/Text";
import { stage } from "./questions/variants";
import { VerifySheet } from "./VerifySheet";
import { AnimatedNumber, Dock, PrimaryButton, ease, screen } from "./ui";

type Phase = "loading" | "intro" | "questions" | "sealing" | "done" | "already" | "closed" | "error";

/** What left the device: the answers, plus the signed token for group responses. */
export type Sent = { answers: Answers; token?: string; signature?: string };

export function SurveyFlow({ id, tier = "group", onExit, onResults }: { id: string; tier?: Tier; onExit?: () => void; onResults: () => void }) {
  // The shared-link version keeps its own saved state, apart from the group one.
  const draftKey = (id: string) => `${tier === "open" ? "open-" : ""}draft:${id}`;
  const doneKey = (id: string) => `${tier === "open" ? "open-" : ""}done:${id}`;
  const [detail, setDetail] = useState<SurveyDetail | OpenSurveyDetail | null>(null);
  const [phase, setPhase] = useState<Phase>("loading");
  const [answers, setAnswers] = useState<Answers>(() => getJSON<Answers>(draftKey(id)) ?? {});
  const [index, setIndex] = useState(0);
  const [dir, setDir] = useState(1);
  const [verifyOpen, setVerifyOpen] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [sent, setSent] = useState<Sent | undefined>(() => getJSON<Sent>(doneKey(id)));
  const answersRef = useRef(answers);
  answersRef.current = answers;
  const advanceTimer = useRef<number>(undefined);

  // A draft saved before the survey changed can hold answers that no longer fit; drop those.
  const fitDraft = (d: SurveyDetail | OpenSurveyDetail) => {
    const kept = keepFittingAnswers(d.survey, answersRef.current);
    if (Object.keys(kept).length === Object.keys(answersRef.current).length) return;
    answersRef.current = kept;
    setAnswers(kept);
    setJSON(draftKey(id), kept);
  };

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        if (tier === "open") {
          const d = await api.open.survey(id);
          if (cancelled) return;
          fitDraft(d);
          setDetail(d);
          setPhase(getJSON(doneKey(id)) ? "done" : d.status !== "open" ? "closed" : "intro");
          return;
        }
        const d = await api.survey(id);
        forgetIfNotIssued(id, d.issued);
        if (!d.issued) setSent(undefined);
        const token = await loadTokenState(id);
        if (cancelled) return;
        fitDraft(d);
        setDetail(d);
        if (getJSON(doneKey(id))) setPhase("done");
        else if (d.status !== "open") setPhase("closed");
        // Issued a token on another device (or storage was wiped) — they've had their turn.
        else if (d.issued && !token) setPhase("already");
        else setPhase("intro");
      } catch (e) {
        if (!cancelled) {
          setError(e instanceof ApiError ? e.code : "network");
          setPhase("error");
        }
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [id, tier]);

  // One screen per question, with its follow-ups sliding in underneath.
  const screens = useMemo(() => (detail ? toScreens(visibleQuestions(detail.survey, answers)) : []), [detail, answers]);
  const onScreen: Question[] | undefined = screens[index];
  const q = onScreen?.[0];
  const isLast = index === screens.length - 1;

  // Keep a gentle hue drift in the background tied to progress.
  useEffect(() => {
    const p = phase === "questions" ? (index + 1) / Math.max(1, screens.length) : phase === "done" || phase === "sealing" ? 1 : 0;
    document.documentElement.style.setProperty("--p", String(p));
    return () => document.documentElement.style.setProperty("--p", "0");
  }, [phase, index, screens.length]);

  const setAnswer = (qid: string, v: Answer) => {
    const next = { ...answersRef.current, [qid]: v };
    answersRef.current = next;
    setAnswers(next);
    setJSON(draftKey(id), next);
  };

  const go = (to: number) => {
    window.clearTimeout(advanceTimer.current);
    setDir(to > index ? 1 : -1);
    setIndex(to);
  };

  const submit = async () => {
    if (!detail) return;
    const clean = sanitizeAnswers(detail.survey, answersRef.current);
    if (!clean.ok) return setError("Please answer every question.");
    setPhase("sealing");
    haptic.tap("medium");
    const started = Date.now();
    try {
      let payload: Sent;
      if ("publicKey" in detail) {
        const { token, signature } = await obtainToken(id, detail.publicKey);
        payload = { token, signature, answers: clean.answers };
        try {
          await api.submit(id, { token, signature, answers: clean.answers });
        } catch (e) {
          // A retry after a dropped response lands here; the answers are already in.
          if (!(e instanceof ApiError && e.code === "already_submitted")) throw e;
        }
      } else {
        payload = { answers: clean.answers };
        await api.open.submit(id, clean.answers);
      }
      setJSON(doneKey(id), payload);
      remove(draftKey(id));
      setSent(payload);
      // Let the seal animation breathe even when the network is instant.
      await new Promise((r) => setTimeout(r, Math.max(0, 1500 - (Date.now() - started))));
      haptic.success();
      setPhase("done");
    } catch (e) {
      if (e instanceof ApiError && e.code === "already_issued") return setPhase("already");
      setError(e instanceof ApiError && e.code === "closed" ? "This survey has just closed." : "Couldn’t send. Check your connection and try again.");
      setPhase("questions");
    }
  };

  const begin = () => {
    haptic.tap("medium");
    // Resume at the first screen still waiting for an answer.
    const firstOpen = screens.findIndex((s) => s.some((x) => !x.optional && !answered(x, answers[x.id])));
    setDir(1);
    setIndex(firstOpen === -1 ? screens.length - 1 : firstOpen);
    setPhase("questions");
  };

  const next = () => {
    if (isLast) return void submit();
    haptic.tap("light");
    go(index + 1);
  };

  const onChange = (changed: Question, v: Answer) => {
    if (!detail) return;
    setError(null);
    setAnswer(changed.id, v);
    window.clearTimeout(advanceTimer.current);
    // Single-tap questions move on by themselves once the screen is done, after the selection has had a
    // beat to land. If the tap opened a follow-up instead, stay put and let it slide in.
    const after = toScreens(visibleQuestions(detail.survey, answersRef.current))[index] ?? [];
    const done = after.every((x) => x.optional || answered(x, answersRef.current[x.id]));
    const tapped = changed.type === "single" || changed.type === "scale";
    if (tapped && done && after[after.length - 1]?.id === changed.id && !isLast) {
      const at = index;
      advanceTimer.current = window.setTimeout(() => {
        setDir(1);
        setIndex((i) => (i === at ? i + 1 : i));
      }, 460);
    }
  };

  useBackButton(
    verifyOpen
      ? null
      : phase === "questions"
        ? () => (index > 0 ? go(index - 1) : setPhase("intro"))
        : (onExit ?? null),
  );

  if (!detail || phase === "loading") {
    return phase === "error" ? (
      <Message title="Couldn’t open this survey" body={errorText(error)} action={onExit && "Back"} onAction={onExit} />
    ) : (
      <motion.main className="page centered" {...screen}>
        <span className="spinner delayed" style={{ color: "var(--text-3)" }} />
      </motion.main>
    );
  }

  const survey = detail.survey;
  const hasDraft = Object.keys(answers).length > 0;
  const canContinue = !!onScreen && onScreen.every((x) => x.optional || answered(x, answers[x.id]));
  const nothingAnswered = !!onScreen && onScreen.every((x) => !answered(x, answers[x.id]));

  return (
    <>
      <AnimatePresence mode="wait">
        {phase === "intro" && (
          <motion.main key="intro" className="page" {...screen}>
            <span className="chip live">
              <span className="dot pulse" /> Open{survey.closesAt ? ` until ${new Date(survey.closesAt).toLocaleDateString(undefined, { day: "numeric", month: "short" })}` : ""}
            </span>
            <h1 className="display" style={{ marginTop: 22 }}>
              {survey.title}
            </h1>
            {survey.description && (
              <p className="lead">{survey.description}</p>
            )}
            <div className="meta-row">
              <span>
                <List /> {mainQuestions(survey).length} questions
              </span>
              <span>
                <Clock /> About {estimateMinutes(survey)} min
              </span>
              <span className="tabular">
                {detail.responses} answered
              </span>
            </div>
            <motion.button className="anon-row" whileTap={{ scale: 0.985 }} onClick={() => setVerifyOpen(true)}>
              <span className="anon-icon">
                <Shield />
              </span>
              <span className="anon-text">
                <strong>Anonymity by design</strong>
                Your answers are private. Tap to verify.
              </span>
              <span style={{ color: "var(--text-3)", display: "grid" }}>
                <ChevronRight />
              </span>
            </motion.button>
          </motion.main>
        )}

        {phase === "questions" && q && (
          <motion.main key="questions" className="page" {...screen}>
            <div className="q-top">
              <div className="progress">
                <motion.div className="progress-fill" initial={false} animate={{ scaleX: (index + 1) / screens.length }} transition={{ type: "spring", stiffness: 120, damping: 22 }} />
              </div>
              <span className="q-count tabular">
                <AnimatedNumber value={index + 1} />/{screens.length}
              </span>
            </div>

            <div className="q-stage">
              <AnimatePresence mode="popLayout" custom={dir} initial={false}>
                <motion.section key={q.id} custom={dir} variants={stage} initial="enter" animate="center" exit="exit">
                  <h2 className="q-title">{q.title}</h2>
                  {q.description && <p className="q-desc">{q.description}</p>}
                  <div className="q-body">
                    <QuestionInput q={q} value={answers[q.id]} onChange={(v) => onChange(q, v)} />
                  </div>
                  <AnimatePresence initial={false}>
                    {onScreen!.slice(1).map((f) => (
                      <FollowUp key={f.id} q={f}>
                        <QuestionInput q={f} value={answers[f.id]} onChange={(v) => onChange(f, v)} />
                      </FollowUp>
                    ))}
                  </AnimatePresence>
                </motion.section>
              </AnimatePresence>
            </div>
          </motion.main>
        )}

        {(phase === "sealing" || phase === "done") && (
          <Finale key="finale" sealed={phase === "done"} title={survey.title} url={shareLink(id)} links={survey.links} onResults={onResults} onVerify={() => setVerifyOpen(true)} />
        )}

        {phase === "already" && (
          <Message key="already" title="You’ve already answered this one" body="Everyone gets one response per survey. Thanks for taking part." action="See results" onAction={onResults} />
        )}

        {phase === "closed" && (
          <Message
            key="closed"
            title={detail.status === "upcoming" ? "Not open yet" : "This survey has closed"}
            body={detail.status === "upcoming" ? "Check back soon." : "Thanks to everyone who took part."}
            action="See results"
            onAction={onResults}
          />
        )}
      </AnimatePresence>

      {/* One bottom bar for the intro and the questions, so the button stays put when you press Start. */}
      {(phase === "intro" || (phase === "questions" && q)) && (
        <Dock>
          <AnimatePresence>
            {error && phase === "questions" && (
              <motion.p initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} style={{ margin: "0 0 8px", textAlign: "center", fontSize: 14, color: "#e5484d" }}>
                {error}
              </motion.p>
            )}
          </AnimatePresence>
          {phase === "intro" || !q ? (
            <PrimaryButton label={hasDraft ? "Continue where you left off" : "Start"} icon={<ArrowRight />} onClick={begin} />
          ) : (
            <PrimaryButton
              label={isLast ? "Submit" : nothingAnswered && q.optional ? "Skip" : "Continue"}
              icon={isLast ? <Lock size={17} /> : undefined}
              disabled={!canContinue}
              onClick={next}
            />
          )}
        </Dock>
      )}

      <VerifySheet
        key={sent ? "sent" : "unsent"}
        open={verifyOpen}
        onClose={() => setVerifyOpen(false)}
        fingerprint={"fingerprint" in detail ? detail.fingerprint : undefined}
        repoUrl={detail.meta.repoUrl}
        sent={sent}
      />
    </>
  );
}

function QuestionInput({ q, value, onChange }: { q: Question; value: Answer | undefined; onChange: (v: Answer) => void }) {
  switch (q.type) {
    case "single":
      return <Single q={q} value={value as string | undefined} onChange={onChange} />;
    case "multi":
      return <Multi q={q} value={value as string[] | undefined} onChange={onChange} />;
    case "scale":
      return <Scale q={q} value={value as number | undefined} onChange={onChange} />;
    case "slider":
      return <Slider q={q} value={value as number | undefined} onChange={onChange} />;
    case "ranking":
      return <Ranking q={q} value={value as string[] | undefined} onChange={onChange} />;
    case "text":
      return <Text q={q} value={value as string | undefined} onChange={onChange} />;
  }
}

/** A follow-up question: unfolds under the answer that opened it, then brings itself into view. */
function FollowUp({ q, children }: { q: Question; children: ReactNode }) {
  const ref = useRef<HTMLDivElement>(null);
  return (
    <motion.div
      ref={ref}
      className="follow"
      initial={{ opacity: 0, height: 0 }}
      animate={{ opacity: 1, height: "auto" }}
      exit={{ opacity: 0, height: 0 }}
      transition={{ duration: 0.45, ease }}
      onAnimationComplete={(def) => {
        if (typeof def === "object" && "height" in def && def.height === "auto") ref.current?.scrollIntoView({ behavior: "smooth", block: "nearest" });
      }}
    >
      <div className="follow-inner">
        <h3 className="q-follow-title">{q.title}</h3>
        {q.description && <p className="q-desc">{q.description}</p>}
        <div className="q-body">{children}</div>
      </div>
    </motion.div>
  );
}

// The thank-you screen plays in order: tick, "Thank you", then Share arrives, then the extra links.
const SHARE_AT = 1.05;
const LINKS_AT = SHARE_AT + 0.75;

function Finale({ sealed, title, url, links, onResults, onVerify }: { sealed: boolean; title: string; url: string; links?: SurveyLink[]; onResults: () => void; onVerify: () => void }) {
  const [line, setLine] = useState(0);
  useEffect(() => {
    if (sealed) return;
    const t = setTimeout(() => setLine(1), 750);
    return () => clearTimeout(t);
  }, [sealed]);
  const sealingText = ["Sending your answers", "Almost done"][line];

  return (
    <motion.main className="page centered" {...screen}>
      <div className="seal">
        <AnimatePresence>
          {!sealed && <motion.span key="ring" className="seal-ring" exit={{ opacity: 0, scale: 1.15 }} transition={{ duration: 0.4 }} />}
        </AnimatePresence>
        {sealed && (
          <>
            <motion.span className="seal-ripple" initial={{ scale: 1, opacity: 0.6 }} animate={{ scale: 2.2, opacity: 0 }} transition={{ duration: 1.4, ease }} />
            <motion.span className="seal-ripple" initial={{ scale: 1, opacity: 0.4 }} animate={{ scale: 1.7, opacity: 0 }} transition={{ duration: 1.4, delay: 0.15, ease }} />
            <motion.span className="seal-core" initial={{ scale: 0.4, opacity: 0 }} animate={{ scale: 1, opacity: 1 }} transition={{ type: "spring", stiffness: 260, damping: 24 }} />
          </>
        )}
        <AnimatePresence mode="wait">
          {sealed ? (
            <motion.svg key="check" className="seal-icon" width="46" height="46" viewBox="0 0 24 24" fill="none" stroke="#fff" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round">
              <motion.path d="M5 12.5l4.5 4.5L19 7.5" initial={{ pathLength: 0 }} animate={{ pathLength: 1 }} transition={{ duration: 0.5, delay: 0.2, ease: "easeOut" }} />
            </motion.svg>
          ) : (
            <motion.span key="lock" className="seal-icon" initial={{ scale: 0.8, opacity: 0 }} animate={{ scale: [1, 1.08, 1], opacity: 1 }} exit={{ scale: 0.6, opacity: 0, transition: { duration: 0.2 } }} transition={{ scale: { repeat: Infinity, duration: 1.6 }, opacity: { duration: 0.3 } }}>
              <Lock size={30} />
            </motion.span>
          )}
        </AnimatePresence>
      </div>

      <AnimatePresence mode="wait">
        {sealed ? (
          <motion.div key="done" initial={{ opacity: 0, y: 14, filter: "blur(6px)" }} animate={{ opacity: 1, y: 0, filter: "blur(0px)" }} transition={{ duration: 0.7, delay: 0.25, ease }}>
            <h1 className="finale-title">Thank you.</h1>
            <p className="finale-sub">Your answers are in.</p>
          </motion.div>
        ) : (
          <motion.p key={sealingText} className="finale-sub" style={{ marginTop: 0 }} initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -8 }} transition={{ duration: 0.35, ease }}>
            {sealingText}…
          </motion.p>
        )}
      </AnimatePresence>

      {sealed && (
        <div className="finale-rows">
          <ShareRow url={url} title={title} />
          {links
            ?.filter((l) => l.url)
            .map((l, i) => (
              <LinkRow key={l.url} link={l} delay={LINKS_AT + i * 0.12} />
            ))}
        </div>
      )}

      {sealed && (
        <Dock>
          <PrimaryButton label="See results" icon={<ArrowRight />} onClick={onResults} />
          <motion.button className="btn-ghost" onClick={onVerify} whileTap={{ scale: 0.97 }}>
            See what was sent
          </motion.button>
        </Dock>
      )}
    </motion.main>
  );
}

/** The one thing we most want people to do next, so it gets an entrance of its own. */
function ShareRow({ url, title }: { url: string; title: string }) {
  const [note, setNote] = useState<string | null>(null);
  useEffect(() => {
    // A light tap as it lands, so it's felt as well as seen.
    const t = setTimeout(() => haptic.tap("light"), SHARE_AT * 1000 + 180);
    return () => clearTimeout(t);
  }, []);
  const share = async () => {
    haptic.tap("light");
    const result = await shareOrCopy(url, title);
    if (result === "copied") {
      haptic.success();
      setNote("Link copied. Paste it anywhere.");
    } else if (result === "failed") setNote(url);
  };
  return (
    <motion.button
      className="anon-row share-row"
      initial={{ opacity: 0, y: 26, scale: 0.94 }}
      animate={{ opacity: 1, y: 0, scale: 1 }}
      transition={{ delay: SHARE_AT, type: "spring", stiffness: 210, damping: 29 }}
      whileTap={{ scale: 0.985 }}
      onClick={share}
    >
      <span className="share-orbit" aria-hidden />
      <span className="share-shine" aria-hidden />
      <span className="anon-icon share-icon">
        <span className="share-ping" aria-hidden />
        {/* The paper plane flies off and comes back round, once. */}
        <motion.span
          style={{ display: "grid" }}
          animate={{ x: [0, 22, -22, 0], y: [0, -22, 22, 0], opacity: [1, 0, 0, 1] }}
          transition={{ delay: SHARE_AT + 0.45, duration: 0.9, times: [0, 0.4, 0.42, 1], ease: "easeInOut" }}
        >
          <Send />
        </motion.span>
      </span>
      <span className="anon-text">
        <strong>Share the survey</strong>
        <AnimatePresence mode="popLayout" initial={false}>
          <motion.span key={note ?? "hint"} initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={{ duration: 0.2, ease }}>
            {note ?? "Send the link to anyone who should answer. It opens in any browser."}
          </motion.span>
        </AnimatePresence>
      </span>
    </motion.button>
  );
}

function LinkRow({ link, delay }: { link: SurveyLink; delay: number }) {
  return (
    <motion.button
      className="anon-row link-card"
      initial={{ opacity: 0, y: 14 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ delay, duration: 0.55, ease }}
      whileTap={{ scale: 0.985 }}
      onClick={() => {
        haptic.tap("light");
        openLink(link.url);
      }}
    >
      <span className="anon-icon link-icon">{link.icon === "chart" ? <Chart /> : <Book />}</span>
      <span className="anon-text">
        <strong>{link.title}</strong>
        {link.body}
      </span>
      <span style={{ color: "var(--text-3)", display: "grid" }}><External /></span>
    </motion.button>
  );
}

export function Message({ title, body, action, onAction }: { title: string; body: string; action?: string; onAction?: () => void }) {
  return (
    <motion.main className="page centered" {...screen}>
      <div className="seal" style={{ width: 88, height: 88, marginBottom: 28 }}>
        <span className="seal-core" style={{ opacity: 0.14, boxShadow: "none" }} />
        <span className="seal-icon" style={{ color: "var(--accent)" }}>
          <Shield size={30} />
        </span>
      </div>
      <div>
        <h1 className="finale-title" style={{ fontSize: 28 }}>
          {title}
        </h1>
        <p className="finale-sub">{body}</p>
      </div>
      {action && (
        <Dock>
          <PrimaryButton label={action} onClick={onAction} />
        </Dock>
      )}
    </motion.main>
  );
}

function errorText(code: string | null) {
  if (code === "not_member") return "This survey is only for members of the group.";
  if (code === "unauthorized") return "Please reopen this from Telegram.";
  if (code === "not_found") return "This survey doesn’t exist any more.";
  return "Check your connection and try again.";
}
