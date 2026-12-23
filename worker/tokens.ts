// Blind RSA (RFC 9474). The server signs a token it cannot see, so it never learns which token
// — and therefore which answers — belongs to which member. Each survey has its own key pair so
// a token from one survey can't be spent on another.

import { RSABSSA } from "@cloudflare/blindrsa-ts";
import { formatFingerprint, fromB64, toB64, toHex } from "../shared/encoding";
import type { Env } from "./env";

const ALG = { name: "RSA-PSS", hash: "SHA-384" };
const suite = () => RSABSSA.SHA384.PSS.Randomized({ supportsRSARAW: true });

export interface SurveyKeys {
  publicSpki: string;
  fingerprint: string;
  publicKey: CryptoKey;
  privateKey: CryptoKey;
}

const cache = new Map<string, SurveyKeys>();

async function load(env: Env, surveyId: string) {
  return env.DB.prepare("SELECT public_spki, private_pkcs8 FROM survey_keys WHERE survey_id = ?")
    .bind(surveyId)
    .first<{ public_spki: string; private_pkcs8: string }>();
}

/** Loads the survey's key pair, creating it on first use. (scripts/keygen.mjs can pre-create keys instead.) */
export async function getKeys(env: Env, surveyId: string): Promise<SurveyKeys> {
  const hit = cache.get(surveyId);
  if (hit) return hit;

  let row = await load(env, surveyId);
  if (!row) {
    const pair = await RSABSSA.SHA384.generateKey({ modulusLength: 2048, publicExponent: new Uint8Array([1, 0, 1]) });
    const spki = toB64((await crypto.subtle.exportKey("spki", pair.publicKey)) as ArrayBuffer);
    const pkcs8 = toB64((await crypto.subtle.exportKey("pkcs8", pair.privateKey)) as ArrayBuffer);
    await env.DB.prepare("INSERT OR IGNORE INTO survey_keys (survey_id, public_spki, private_pkcs8) VALUES (?, ?, ?)")
      .bind(surveyId, spki, pkcs8)
      .run();
    row = (await load(env, surveyId))!;
  }

  const spkiBytes = fromB64(row.public_spki);
  const keys: SurveyKeys = {
    publicSpki: row.public_spki,
    fingerprint: formatFingerprint(toHex(await crypto.subtle.digest("SHA-256", spkiBytes))),
    publicKey: await crypto.subtle.importKey("spki", spkiBytes, ALG, true, ["verify"]),
    privateKey: await crypto.subtle.importKey("pkcs8", fromB64(row.private_pkcs8), ALG, true, ["sign"]),
  };
  cache.set(surveyId, keys);
  return keys;
}

export function blindSign(keys: SurveyKeys, blindedMsg: Uint8Array): Promise<Uint8Array> {
  return suite().blindSign(keys.privateKey, blindedMsg);
}

export function verifyToken(keys: SurveyKeys, message: Uint8Array, signature: Uint8Array): Promise<boolean> {
  return suite().verify(keys.publicKey, signature, message).catch(() => false);
}
