// Pre-creates a survey's signing key in the production database.
// The Worker can create keys itself on first use, but RSA key generation can exceed the
// Workers free plan's CPU limit — run this once per new survey to avoid that.
// Usage: node scripts/keygen.mjs <surveyId>

import { RSABSSA } from "@cloudflare/blindrsa-ts";
import { execFileSync } from "node:child_process";

const surveyId = process.argv[2];
if (!surveyId || !/^[\w-]+$/.test(surveyId)) {
  console.error("Usage: node scripts/keygen.mjs <surveyId>");
  process.exit(1);
}

const pair = await RSABSSA.SHA384.generateKey({ modulusLength: 2048, publicExponent: new Uint8Array([1, 0, 1]) });
const b64 = (buf) => Buffer.from(buf).toString("base64");
const spki = b64(await crypto.subtle.exportKey("spki", pair.publicKey));
const pkcs8 = b64(await crypto.subtle.exportKey("pkcs8", pair.privateKey));

const sql = [
  "CREATE TABLE IF NOT EXISTS survey_keys (survey_id TEXT PRIMARY KEY, public_spki TEXT NOT NULL, private_pkcs8 TEXT NOT NULL) WITHOUT ROWID;",
  `INSERT OR IGNORE INTO survey_keys (survey_id, public_spki, private_pkcs8) VALUES ('${surveyId}', '${spki}', '${pkcs8}');`,
].join("\n");

execFileSync("npx", ["wrangler", "d1", "execute", "vibes-sentinel", "--remote", "--command", sql], { stdio: "inherit" });
console.log(`Key ready for ${surveyId} (an existing key is never replaced).`);
