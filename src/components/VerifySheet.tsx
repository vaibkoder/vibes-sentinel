import { AnimatePresence, motion } from "motion/react";
import { useState } from "react";
import { haptic, openLink } from "../lib/telegram";
import { Sheet } from "./Chrome";
import { ChevronRight, Copy, Envelope, External, List, Send, Sparkle, UserCheck } from "./Icons";
import type { Sent } from "./SurveyFlow";
import { ease } from "./ui";

const STEPS = [
  {
    icon: <UserCheck />,
    title: "The app checks you’re in the group",
    body: "Telegram confirms who you are. That’s only used to make sure each person answers once.",
  },
  {
    icon: <Envelope />,
    title: "Your phone gets a one-time code",
    body: "Your phone makes up a random code and gets the server to approve it in scrambled form. The server never sees the actual code, so it can’t tell later whose it was.",
  },
  {
    icon: <Send />,
    title: "Your answers go with that code only",
    body: "No name, username or Telegram ID is sent with them. The server can see the code is valid, but not who it belongs to.",
  },
];

// The shared link has no sign-in at all, so there's less to explain.
const OPEN_STEPS = [
  {
    icon: <UserCheck />,
    title: "No sign-in",
    body: "This link doesn’t ask who you are. There’s no login, and nothing connects your answers to a Telegram account or anything else.",
  },
  {
    icon: <Send />,
    title: "Nothing about you goes with your answers",
    body: "No name, email or device ID is sent with them.",
  },
  {
    icon: <List />,
    title: "Kept apart from the group’s results",
    body: "Answers from this link are shown separately from the group members’ results, and the two are never added together.",
  },
];

function auditPrompt(repoUrl: string, fingerprint?: string) {
  if (!fingerprint) {
    return [
      `Please audit the anonymity of this open-source survey app: ${repoUrl}`,
      "",
      "I answered through its shared browser link (/s/<survey>), which has no sign-in. It says only the answers are sent, to /api/open/<survey>/responses, and that they're stored apart from the verified group responses.",
      "",
      "Questions: (1) Does the client send anything that could identify me? (2) Does the server store anything beyond the answers and the day? (3) Are these answers ever mixed into the group's results?",
      "",
      "Start with src/lib/api.ts, src/components/SurveyFlow.tsx and worker/index.ts.",
    ].join("\n");
  }
  return [
    `Please audit the anonymity of this open-source Telegram Mini App survey: ${repoUrl}`,
    "",
    "How it says it works: members prove group membership with Telegram initData to receive an RSA blind signature (RFC 9474, @cloudflare/blindrsa-ts) on a token they generate. They then submit answers with only the unblinded token and signature, in a request that carries no Telegram identity.",
    "",
    "Questions: (1) Can whoever runs the server link any submitted answer to a Telegram user? (2) Does the client ever send identity alongside answers? (3) Do the database tables store anything that could join issuances to responses?",
    "",
    "Start with src/lib/token.ts, src/lib/api.ts and worker/index.ts.",
    `The survey key fingerprint shown in the app is ${fingerprint}.`,
  ].join("\n");
}

export function VerifySheet({
  open,
  onClose,
  fingerprint,
  repoUrl,
  sent,
}: {
  open: boolean;
  onClose: () => void;
  fingerprint?: string;
  repoUrl: string;
  sent?: Sent;
}) {
  const [showPayload, setShowPayload] = useState(!!sent);
  const [copied, setCopied] = useState(false);
  const prompt = auditPrompt(repoUrl, fingerprint);

  const payloadText = !fingerprint
    ? JSON.stringify({ answers: sent?.answers ?? { "…": "…" } }, null, 2)
    : sent?.token && sent.signature
      ? JSON.stringify({ token: sent.token.slice(0, 24) + "…", signature: sent.signature.slice(0, 24) + "…", answers: sent.answers }, null, 2)
      : JSON.stringify({ token: "a random code made on your phone", signature: "the server’s approval of that code", answers: { "…": "…" } }, null, 2);

  return (
    <Sheet open={open} onClose={onClose}>
      <h2 className="sheet-title">How your answers stay anonymous</h2>
      <p className="lead" style={{ marginTop: 10, fontSize: 15.5 }}>
        No one can link your answers to you, including whoever runs this survey. Here’s how it works.
      </p>

      <ol className="steps">
        {(fingerprint ? STEPS : OPEN_STEPS).map((s, i) => (
          <motion.li key={s.title} className="step" initial={{ opacity: 0, x: -10 }} animate={{ opacity: 1, x: 0 }} transition={{ delay: 0.15 + i * 0.08, duration: 0.5, ease }}>
            <span className="step-icon">{s.icon}</span>
            <span className="step-text">
              <strong>{s.title}</strong>
              <span>{s.body}</span>
            </span>
          </motion.li>
        ))}
      </ol>

      {fingerprint && (
        <div className="fp-card">
          <div className="fp-label">
            <span>Key fingerprint</span>
            <button
              className="copy-btn"
              onClick={() => {
                navigator.clipboard?.writeText(fingerprint).catch(() => {});
                haptic.tap("soft");
                setCopied(true);
                setTimeout(() => setCopied(false), 1600);
              }}
            >
              <Copy /> {copied ? "Copied" : "Copy"}
            </button>
          </div>
          <code className="fp-code mono">{fingerprint}</code>
          <p className="fp-note">Everyone in the group should see this same code. Compare it with someone else: if it matches, you’re both using the same key, so no one’s answers can be picked out.</p>
        </div>
      )}

      <button className="disclosure" onClick={() => setShowPayload((s) => !s)}>
        <span>{`What your ${fingerprint ? "phone" : "browser"} ${sent ? "sent" : "will send"}`}</span>
        <motion.span animate={{ rotate: showPayload ? 90 : 0 }} transition={{ duration: 0.3, ease }} style={{ display: "grid", color: "var(--text-3)" }}>
          <ChevronRight />
        </motion.span>
      </button>
      <AnimatePresence initial={false}>
        {showPayload && (
          <motion.div initial={{ height: 0, opacity: 0 }} animate={{ height: "auto", opacity: 1 }} exit={{ height: 0, opacity: 0 }} transition={{ duration: 0.4, ease }} style={{ overflow: "hidden" }}>
            <pre className="payload mono">{payloadText}</pre>
          </motion.div>
        )}
      </AnimatePresence>

      {repoUrl && (
        <>
          <p className="section-title" style={{ marginTop: 28 }}>
            Check it yourself
          </p>
          <div className="verify-actions">
            <motion.button className="btn-secondary" whileTap={{ scale: 0.97 }} onClick={() => openLink(`https://claude.ai/new?q=${encodeURIComponent(prompt)}`)}>
              <Sparkle /> Ask Claude
            </motion.button>
            <motion.button className="btn-secondary" whileTap={{ scale: 0.97 }} onClick={() => openLink(`https://chatgpt.com/?q=${encodeURIComponent(prompt)}`)}>
              <Sparkle /> Ask ChatGPT
            </motion.button>
          </div>
          <button className="link-row" style={{ width: "100%" }} onClick={() => openLink(repoUrl)}>
            See the code on GitHub <External />
          </button>
        </>
      )}
    </Sheet>
  );
}
