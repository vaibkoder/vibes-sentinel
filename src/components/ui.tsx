// Shared motion primitives: the feel of the whole app lives in these few springs and reveals.

import { AnimatePresence, motion, useInView, useSpring, useTransform, type Transition } from "motion/react";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { goBack, inTelegram, useHasBack } from "../lib/telegram";
import { ChevronLeft } from "./Icons";

// Both springs are critically damped: they arrive and stop, with no overshoot to wobble back from.
export const spring: Transition = { type: "spring", stiffness: 380, damping: 38, mass: 0.9 };
export const softSpring: Transition = { type: "spring", stiffness: 170, damping: 26 };
export const ease = [0.2, 0.8, 0.2, 1] as const;

const formatters = new Map<number, Intl.NumberFormat>();
/** With `trim`, whole numbers drop their decimals (2 → "2", 2.5 → "2.5", 10000 → "10,000"). */
export function formatNumber(n: number, decimals = 0, trim = false) {
  if (trim && Number.isInteger(Number(n.toFixed(decimals)))) decimals = 0;
  if (!formatters.has(decimals)) formatters.set(decimals, new Intl.NumberFormat(undefined, { minimumFractionDigits: decimals, maximumFractionDigits: decimals }));
  return formatters.get(decimals)!.format(n);
}

/** A number that springs to its value. With `from`, it counts up once it scrolls into view. */
export function AnimatedNumber({ value, decimals = 0, from, className, trim }: { value: number; decimals?: number; from?: number; className?: string; trim?: boolean }) {
  const ref = useRef<HTMLSpanElement>(null);
  const inView = useInView(ref, { once: true, margin: "-40px" });
  const mv = useSpring(from ?? value, { stiffness: 140, damping: 24, mass: 0.8 });
  const text = useTransform(mv, (v) => formatNumber(v, decimals, trim));
  // Numbers already on screen when they mount start straight away; ones further down wait to be scrolled to.
  const [onScreen] = useState(() => ({ checked: false, value: false }));
  useEffect(() => {
    if (!onScreen.checked && ref.current) {
      const r = ref.current.getBoundingClientRect();
      onScreen.checked = true;
      onScreen.value = r.top < window.innerHeight && r.bottom > 0;
    }
    if (from === undefined || inView || onScreen.value) mv.set(value);
  }, [value, inView, from, mv, onScreen]);
  // The final value sits invisibly underneath and sets the width, so text beside the number
  // doesn't slide around while the digits count up.
  const final = formatNumber(value, decimals, trim);
  return (
    <span ref={ref} className={`num ${className ?? ""}`}>
      <span className="num-ghost" aria-hidden>
        {final}
      </span>
      <motion.span className="num-live">{text}</motion.span>
    </span>
  );
}

export function PrimaryButton({ label, onClick, disabled, loading, icon }: { label: string; onClick?: () => void; disabled?: boolean; loading?: boolean; icon?: ReactNode }) {
  // Sweep a highlight across the button each time it becomes available. Only the highlight
  // remounts; the button itself stays put so nothing shifts.
  const [shineKey, setShineKey] = useState(0);
  const was = useRef(disabled);
  useEffect(() => {
    if (was.current && !disabled) setShineKey((k) => k + 1);
    was.current = disabled;
  }, [disabled]);

  return (
    <motion.button
      className="btn-primary"
      disabled={disabled || loading}
      onClick={onClick}
      initial={false}
      animate={{ opacity: disabled ? 0.28 : 1 }}
      whileTap={disabled || loading ? undefined : { scale: 0.975 }}
      transition={{ ...spring, opacity: { duration: 0.25 } }}
    >
      {shineKey > 0 && <span key={shineKey} className="sweep" aria-hidden />}
      <AnimatePresence mode="popLayout" initial={false}>
        <motion.span
          key={loading ? "loading" : label}
          className="label"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.2, ease }}
        >
          {loading ? <span className="spinner" /> : null}
          {label}
          {!loading && icon}
        </motion.span>
      </AnimatePresence>
    </motion.button>
  );
}

export function Dock({ children }: { children: ReactNode }) {
  return createPortal(
    <motion.div className="dock" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={{ duration: 0.3, ease }}>
      <div className="dock-inner">{children}</div>
    </motion.div>,
    document.body,
  );
}

/** Outside Telegram there's no native back button, so draw one. */
export function BrowserBack() {
  const hasBack = useHasBack();
  if (inTelegram) return null;
  return (
    <AnimatePresence>
      {hasBack && (
        <motion.button className="back-fab" onClick={goBack} initial={{ opacity: 0, scale: 0.8 }} animate={{ opacity: 1, scale: 1 }} exit={{ opacity: 0, scale: 0.8 }} whileTap={{ scale: 0.9 }} aria-label="Back">
          <ChevronLeft />
        </motion.button>
      )}
    </AnimatePresence>
  );
}

// Every screen arrives as one piece with a plain cross-fade. Nothing on it moves into place.
export const screen = {
  initial: { opacity: 0 },
  animate: { opacity: 1, transition: { duration: 0.35, ease } },
  exit: { opacity: 0, transition: { duration: 0.15, ease } },
};
