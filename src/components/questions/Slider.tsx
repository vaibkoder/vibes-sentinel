import { animate, motion, useMotionValue, useSpring, useTransform, type AnimationPlaybackControls, type MotionValue } from "motion/react";
import { useEffect, useMemo, useRef, useState } from "react";
import { decimalsOf, snap } from "../../../shared/logic";
import type { SliderQuestion } from "../../../shared/types";
import { haptic } from "../../lib/telegram";
import { AnimatedNumber, formatNumber, spring } from "../ui";

// Ruler magnification, like the macOS Dock: ticks swell near your finger and settle back as it moves on.
const SPREAD = 0.06; // how far the swell reaches, as a fraction of the track
const MAX_TICKS = 60;
// With a softMax, the track first ends there. Holding against the end this long opens the rest,
// so a quick flick can't land on the top value but a real answer up there is one deliberate hold away.
const HOLD_SECONDS = 0.9;

/** Picks tick positions (one per step, thinned out on long ranges) and which ones are major. */
function rulerTicks(min: number, max: number, step: number) {
  const steps = Math.round((max - min) / step);
  const every = Math.ceil(steps / MAX_TICKS);
  const range = max - min;
  const major = [1, 2, 5, 10, 20, 25, 50, 100, 250, 500, 1000].map((m) => m * Math.max(step, 1)).find((m) => range / m <= 8) ?? range;
  const ticks: { at: number; major: boolean; value: number }[] = [];
  for (let i = 0; i <= steps; i += every) {
    const value = min + i * step;
    ticks.push({ at: i / steps, value, major: Math.abs(value / major - Math.round(value / major)) < 1e-9 });
  }
  return ticks;
}

function Tick({ at, major, on, center, intensity }: { at: number; major: boolean; on: boolean; center: MotionValue<number>; intensity: MotionValue<number> }) {
  const near = useTransform(center, (c) => Math.exp(-((at - c) ** 2) / (2 * SPREAD ** 2)));
  // At rest a gentle swell marks where you are; while dragging it grows into a full magnifier.
  const scaleY = useTransform([near, intensity], ([n, k]: number[]) => 1 + n * (0.7 + 2.3 * k));
  const opacity = useTransform([near, intensity], ([n, k]: number[]) => 0.3 + n * (0.3 + 0.4 * k));
  return <motion.span className={`tick ${major ? "major" : ""} ${on ? "on" : ""}`} style={{ left: `${at * 100}%`, scaleY, opacity }} />;
}

export function Slider({ q, value, onChange }: { q: SliderQuestion; value?: number; onChange: (v: number) => void }) {
  const step = q.step ?? 1;
  const decimals = decimalsOf(step);
  const [opened, setOpened] = useState(() => !q.softMax || (value ?? 0) > q.softMax);
  const max = opened ? q.max : q.softMax!;
  const touched = value !== undefined;
  const shown = value ?? snap(q.default ?? (q.min + max) / 2, q.min, max, step);
  const pct = ((shown - q.min) / (max - q.min)) * 100;
  const track = useRef<HTMLDivElement>(null);
  const [dragging, setDragging] = useState(false);
  const ticks = useMemo(() => rulerTicks(q.min, max, step), [q.min, max, step]);

  // The magnifier follows the finger smoothly; the thumb and value snap to the nearest step.
  const finger = useMotionValue(pct / 100);
  const center = useSpring(finger, { stiffness: 700, damping: 50 });
  const intensity = useSpring(0, { stiffness: 260, damping: 30 });
  useEffect(() => {
    if (!dragging) finger.set(pct / 100);
  }, [pct, dragging, finger]);

  // Holding at the soft end: a ring fills round the thumb and the thumb strains a little past the end.
  const hold = useMotionValue(0);
  const holding = useRef<AnimationPlaybackControls | null>(null);
  const [straining, setStraining] = useState(false);
  const ring = useTransform(hold, (h) => `conic-gradient(var(--accent) ${h * 360}deg, transparent 0deg)`);
  const strain = useTransform(hold, [0, 1], [0, 9]);

  const startHold = () => {
    if (holding.current) return;
    haptic.tap("soft");
    setStraining(true);
    holding.current = animate(hold, 1, { duration: HOLD_SECONDS * (1 - hold.get()), ease: "linear", onComplete: open });
  };
  const stopHold = () => {
    if (!holding.current) return;
    holding.current.stop();
    holding.current = null;
    setStraining(false);
    animate(hold, 0, { duration: 0.25 });
  };
  function open() {
    holding.current = null;
    setStraining(false);
    hold.set(0);
    haptic.success();
    // Let go of the drag: the thumb glides back to where its value now sits and the ruler squeezes in.
    setDragging(false);
    intensity.set(0);
    setOpened(true);
  }

  const setFromX = (clientX: number) => {
    const rect = track.current!.getBoundingClientRect();
    const raw = (clientX - rect.left) / rect.width;
    const p = Math.min(1, Math.max(0, raw));
    finger.set(p);
    const v = snap(q.min + p * (max - q.min), q.min, max, step);
    if (v !== value) {
      haptic.select();
      onChange(v);
    }
    if (!opened && raw >= 0.995) startHold();
    else stopHold();
  };

  const release = () => {
    stopHold();
    setDragging(false);
    intensity.set(0);
  };

  const nudge = (dir: number) => {
    // Keyboard users step straight through the soft end.
    if (!opened && dir > 0 && shown >= max) return setOpened(true);
    onChange(snap(shown + dir * step, q.min, max, step));
  };

  const atSoftEnd = !opened && touched && shown >= max;
  const hint = straining ? "Keep holding to go higher" : atSoftEnd ? "Hold at the end to go higher" : touched ? "" : "Drag to answer";

  return (
    <div>
      <div className={`slider-value tabular ${touched ? "" : "untouched"}`}>
        {q.prefix && <span className="affix">{q.prefix}</span>}
        <AnimatedNumber value={shown} decimals={decimals} trim />
        {q.suffix && <span className="affix">{q.suffix}</span>}
      </div>

      <div
        ref={track}
        className="track"
        onPointerDown={(e) => {
          try {
            e.currentTarget.setPointerCapture(e.pointerId);
          } catch {
            // Capture is a nicety (keeps the drag when the finger strays off the track); never block on it.
          }
          setDragging(true);
          intensity.set(1);
          setFromX(e.clientX);
        }}
        onPointerMove={(e) => dragging && setFromX(e.clientX)}
        onPointerUp={release}
        onPointerCancel={release}
      >
        <div className="ruler" aria-hidden>
          {ticks.map((t) => (
            <Tick key={t.value} at={t.at} major={t.major} on={touched && t.value <= shown} center={center} intensity={intensity} />
          ))}
        </div>
        <div className="track-rail">
          <div className="track-fill" style={{ width: `${pct}%`, opacity: touched ? 1 : 0.35, transition: dragging ? "none" : "width .5s cubic-bezier(.2,.8,.2,1), opacity .4s" }} />
        </div>
        <motion.div
          className="thumb"
          role="slider"
          tabIndex={0}
          aria-valuemin={q.min}
          aria-valuemax={max}
          aria-valuenow={shown}
          aria-label={q.title}
          style={{ left: `${pct}%`, x: strain, transition: dragging ? "none" : "left .5s cubic-bezier(.2,.8,.2,1)" }}
          animate={{ scale: dragging ? 1.18 : 1 }}
          transition={spring}
          onKeyDown={(e) => {
            if (e.key === "ArrowRight" || e.key === "ArrowUp") nudge(1);
            if (e.key === "ArrowLeft" || e.key === "ArrowDown") nudge(-1);
          }}
        >
          {q.softMax && <motion.span className="thumb-hold" style={{ background: ring }} aria-hidden />}
        </motion.div>
      </div>
      <div className="track-ends tabular">
        <span>
          {q.prefix}
          {formatNumber(q.min, Number.isInteger(q.min) ? 0 : decimals)}
        </span>
        <motion.span key={hint} initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ duration: 0.25 }} style={{ color: straining ? "var(--accent)" : "var(--text-2)" }}>
          {hint}
        </motion.span>
        <motion.span key={max} initial={{ opacity: 0, y: 4 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.35 }}>
          {q.prefix}
          {formatNumber(max, Number.isInteger(max) ? 0 : decimals)}
          {!opened && "+"}
        </motion.span>
      </div>
    </div>
  );
}
