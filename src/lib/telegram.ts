// Thin wrapper over https://core.telegram.org/bots/webapps — everything degrades to a no-op in a normal browser.

import { useEffect, useRef, useSyncExternalStore } from "react";

interface WebApp {
  initData: string;
  initDataUnsafe: { user?: { id: number; first_name?: string }; start_param?: string };
  colorScheme: "light" | "dark";
  version: string;
  isVersionAtLeast(v: string): boolean;
  ready(): void;
  expand(): void;
  disableVerticalSwipes?(): void;
  setHeaderColor?(color: string): void;
  setBackgroundColor?(color: string): void;
  setBottomBarColor?(color: string): void;
  onEvent(event: string, cb: () => void): void;
  openLink(url: string): void;
  BackButton: { show(): void; hide(): void; onClick(cb: () => void): void };
  HapticFeedback: {
    impactOccurred(style: "light" | "medium" | "heavy" | "rigid" | "soft"): void;
    notificationOccurred(type: "error" | "success" | "warning"): void;
    selectionChanged(): void;
  };
  CloudStorage?: {
    removeItem(key: string, cb?: (err: unknown, removed?: boolean) => void): void;
    setItem(key: string, value: string, cb?: (err: unknown) => void): void;
    getItem(key: string, cb: (err: unknown, value?: string) => void): void;
  };
}

declare global {
  interface Window {
    Telegram?: { WebApp: WebApp };
  }
}

const raw = typeof window !== "undefined" ? window.Telegram?.WebApp : undefined;
/** Present only when actually running inside Telegram (the script also loads in plain browsers). */
export const tg: WebApp | undefined = raw?.initData ? raw : undefined;
export const inTelegram = !!tg;
const at = (v: string) => !!tg && tg.isVersionAtLeast(v);

export const startParam = tg?.initDataUnsafe.start_param ?? new URLSearchParams(location.search).get("startapp") ?? undefined;

export const haptic = {
  select: () => at("6.1") && tg!.HapticFeedback.selectionChanged(),
  tap: (style: "light" | "soft" | "medium" | "rigid" = "light") => at("6.1") && tg!.HapticFeedback.impactOccurred(style),
  success: () => at("6.1") && tg!.HapticFeedback.notificationOccurred("success"),
  warn: () => at("6.1") && tg!.HapticFeedback.notificationOccurred("warning"),
};

export function openLink(url: string) {
  if (tg) tg.openLink(url);
  else window.open(url, "_blank", "noopener");
}

// ---- Theme ----

export type Scheme = "light" | "dark";
const media = window.matchMedia("(prefers-color-scheme: dark)");
const currentScheme = (): Scheme => tg?.colorScheme ?? (media.matches ? "dark" : "light");

function applyTheme() {
  const scheme = currentScheme();
  document.documentElement.dataset.theme = scheme;
  document.documentElement.classList.toggle("no-tg", !tg);
  const bg = getComputedStyle(document.documentElement).getPropertyValue("--bg").trim();
  if (at("6.1")) {
    tg!.setHeaderColor?.(bg);
    tg!.setBackgroundColor?.(bg);
  }
  if (at("7.10")) tg!.setBottomBarColor?.(bg);
}

export function initTelegram() {
  applyTheme();
  media.addEventListener("change", applyTheme);
  if (!tg) return;
  tg.ready();
  tg.expand();
  // Stops a downward drag on a slider or ranking from minimising the app.
  if (at("7.7")) tg.disableVerticalSwipes?.();
  tg.onEvent("themeChanged", applyTheme);
}

// ---- Back button: a stack, so the innermost screen or sheet handles it ----

const stack: Array<{ current: () => void }> = [];
const listeners = new Set<() => void>();
const emit = () => listeners.forEach((l) => l());

function syncNative() {
  if (!at("6.1")) return;
  if (stack.length) tg!.BackButton.show();
  else tg!.BackButton.hide();
}

export function goBack() {
  stack[stack.length - 1]?.current();
}

if (tg && at("6.1")) tg.BackButton.onClick(goBack);

export function useBackButton(handler: (() => void) | null) {
  const ref = useRef(handler ?? (() => {}));
  ref.current = handler ?? (() => {});
  const active = !!handler;
  useEffect(() => {
    if (!active) return;
    const entry = { get current() { return ref.current; } };
    stack.push(entry);
    syncNative();
    emit();
    return () => {
      stack.splice(stack.indexOf(entry), 1);
      syncNative();
      emit();
    };
  }, [active]);
}

/** Whether something wants a back button — used to draw our own outside Telegram. */
export function useHasBack(): boolean {
  return useSyncExternalStore(
    (cb) => (listeners.add(cb), () => listeners.delete(cb)),
    () => stack.length > 0,
  );
}
