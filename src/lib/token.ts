// Client half of the blind-signature protocol. This file is the anonymity guarantee:
// the random token and the blinding factor never leave this device; the server only ever sees
// `blinded`, which it cannot connect to the `token` we later submit with the answers.

import { RSABSSA } from "@cloudflare/blindrsa-ts";
import { fromB64, toB64 } from "../../shared/encoding";
import { api } from "./api";
import { getDurable, remove, removeDurable, setDurable } from "./storage";

const suite = () => RSABSSA.SHA384.PSS.Randomized();

interface TokenState {
  token: string; // prepared random message (what gets submitted)
  blinded: string; // what the server sees and signs
  inv: string; // blinding factor — stays on device
  signature?: string; // unblinded signature over `token`
}

const key = (surveyId: string) => `token:${surveyId}`;

/**
 * If the server has no record of issuing this member a code, anything saved here is stale
 * (the survey was reset, say), so start fresh. A saved signature always implies an issuance.
 */
export function forgetIfNotIssued(surveyId: string, issued: boolean) {
  if (issued) return;
  removeDurable(key(surveyId));
  remove(`done:${surveyId}`);
}

export function loadTokenState(surveyId: string) {
  return getDurable<TokenState>(key(surveyId));
}

export async function obtainToken(surveyId: string, publicKeyB64: string): Promise<{ token: string; signature: string }> {
  const publicKey = await crypto.subtle.importKey("spki", fromB64(publicKeyB64), { name: "RSA-PSS", hash: "SHA-384" }, true, ["verify"]);
  let state = await loadTokenState(surveyId);

  if (!state) {
    const prepared = suite().prepare(crypto.getRandomValues(new Uint8Array(32)));
    const { blindedMsg, inv } = await suite().blind(publicKey, prepared);
    state = { token: toB64(prepared), blinded: toB64(blindedMsg), inv: toB64(inv) };
    // Saved before asking the server, so a dropped connection can be retried with the same blinded message.
    setDurable(key(surveyId), state);
  }

  if (!state.signature) {
    const { blindSig } = await api.token(surveyId, state.blinded);
    // finalize() also verifies the signature against the survey's published key.
    const signature = await suite().finalize(publicKey, fromB64(state.token), fromB64(blindSig), fromB64(state.inv));
    state = { ...state, signature: toB64(signature) };
    setDurable(key(surveyId), state);
  }

  return { token: state.token, signature: state.signature! };
}
