// Fills the local dev server with random responses so the results screen has something to show.
// Runs the real client protocol (blind token → submit), acting as new members each run.
// Usage: node scripts/seed-dev.mjs [surveyId] [count] [baseUrl]

import { RSABSSA } from "@cloudflare/blindrsa-ts";

const [surveyId = "example", count = "24", base = "http://localhost:5173"] = process.argv.slice(2);
const suite = RSABSSA.SHA384.PSS.Randomized();
const b64 = (u8) => Buffer.from(u8).toString("base64");
const unb64 = (s) => new Uint8Array(Buffer.from(s, "base64"));
const pick = (a) => a[Math.floor(Math.random() * a.length)];
const values = (opts) => opts.map((o) => (typeof o === "string" ? o : o.value));

// Answers everything; the server drops answers to questions that wouldn't have been shown.
function randomAnswers(survey) {
  const answers = {};
  for (const q of survey.questions) {
    if (q.type === "single") answers[q.id] = pick(values(q.options));
    if (q.type === "multi") {
      const none = q.options.find((o) => o.exclusive);
      const others = values(q.options.filter((o) => !o.exclusive)).sort(() => Math.random() - 0.5);
      const n = 1 + Math.floor(Math.random() * Math.min(q.max ?? others.length, others.length));
      answers[q.id] = none && Math.random() < 0.15 ? [none.value] : others.slice(0, n);
    }
    if (q.type === "scale") answers[q.id] = q.min + Math.floor(Math.random() * (q.max - q.min + 1));
    if (q.type === "slider") {
      const step = q.step ?? 1;
      const center = q.default ?? (q.min + q.max) / 2;
      const raw = center + (Math.random() + Math.random() - 1) * (q.max - q.min) * 0.3;
      answers[q.id] = Math.min(q.max, Math.max(q.min, Math.round(raw / step) * step));
    }
    if (q.type === "ranking") answers[q.id] = values(q.options).sort(() => Math.random() - 0.5);
    if (q.type === "text" && Math.random() < 0.3) answers[q.id] = pick(["All good, thanks.", "Shorter sessions please.", "More of this next time.", "Nothing to add."]);
  }
  return answers;
}

const first = 1000 + Math.floor(Math.random() * 1e6);
for (let i = 0; i < Number(count); i++) {
  const headers = { "content-type": "application/json", "X-Init-Data": `dev:${first + i}` };
  const detail = await (await fetch(`${base}/api/surveys/${surveyId}`, { headers })).json();
  const pk = await crypto.subtle.importKey("spki", unb64(detail.publicKey), { name: "RSA-PSS", hash: "SHA-384" }, true, ["verify"]);
  const token = suite.prepare(crypto.getRandomValues(new Uint8Array(32)));
  const { blindedMsg, inv } = await suite.blind(pk, token);
  const res = await fetch(`${base}/api/surveys/${surveyId}/token`, { method: "POST", headers, body: JSON.stringify({ blindedMsg: b64(blindedMsg) }) });
  if (!res.ok) {
    console.log(`member ${first + i}: ${(await res.json()).error}`);
    continue;
  }
  const signature = await suite.finalize(pk, token, unb64((await res.json()).blindSig), inv);
  const submit = await fetch(`${base}/api/surveys/${surveyId}/responses`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ token: b64(token), signature: b64(signature), answers: randomAnswers(detail.survey) }),
  });
  console.log(`member ${first + i}: ${submit.status}`);
}
