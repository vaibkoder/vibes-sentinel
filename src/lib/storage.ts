import { tg } from "./telegram";

// In local dev outside Telegram, each ?dev=N test member gets their own saved state,
// so switching to a new number is like handing the phone to someone else.
const devUser = !tg && import.meta.env.DEV ? (new URLSearchParams(location.search).get("dev") ?? "1") : null;
const ns = (key: string) => (devUser ? `dev${devUser}:${key}` : key);

export function getJSON<T>(key: string): T | undefined {
  try {
    const v = localStorage.getItem(ns(key));
    return v ? (JSON.parse(v) as T) : undefined;
  } catch {
    return undefined;
  }
}

export function setJSON(key: string, value: unknown) {
  try {
    localStorage.setItem(ns(key), JSON.stringify(value));
  } catch {
    // Storage can be unavailable (private mode); the app still works, it just won't resume.
  }
}

export function remove(key: string) {
  try {
    localStorage.removeItem(ns(key));
  } catch {
    /* ignore */
  }
}

// Token state is also mirrored to Telegram CloudStorage (kept by Telegram, per user, not by the
// survey server) so clearing the webview cache doesn't lock someone out of a token they were issued.

export function setDurable(key: string, value: unknown) {
  setJSON(key, value);
  try {
    tg?.CloudStorage?.setItem(key.replace(/[^A-Za-z0-9_-]/g, "_"), JSON.stringify(value));
  } catch {
    /* ignore */
  }
}

export function removeDurable(key: string) {
  remove(key);
  try {
    tg?.CloudStorage?.removeItem(key.replace(/[^A-Za-z0-9_-]/g, "_"));
  } catch {
    /* ignore */
  }
}

export async function getDurable<T>(key: string): Promise<T | undefined> {
  const local = getJSON<T>(key);
  if (local || !tg?.CloudStorage) return local;
  return new Promise((resolve) => {
    try {
      tg!.CloudStorage!.getItem(key.replace(/[^A-Za-z0-9_-]/g, "_"), (err, value) => {
        if (err || !value) return resolve(undefined);
        try {
          const parsed = JSON.parse(value) as T;
          setJSON(key, parsed);
          resolve(parsed);
        } catch {
          resolve(undefined);
        }
      });
    } catch {
      resolve(undefined);
    }
  });
}
