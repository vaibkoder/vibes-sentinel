import { AnimatePresence, motion, useAnimate } from "motion/react";
import { normOptions } from "../../../shared/logic";
import type { MultiQuestion, SingleQuestion } from "../../../shared/types";
import { haptic } from "../../lib/telegram";
import { spring } from "../ui";

function Check({ on, square }: { on: boolean; square?: boolean }) {
  return (
    <span className={`check ${square ? "square" : ""}`}>
      <AnimatePresence>
        {on && (
          <>
            <motion.span className="check-fill" initial={{ scale: 0.3, opacity: 0 }} animate={{ scale: 1, opacity: 1 }} exit={{ scale: 0.3, opacity: 0 }} transition={spring} />
            <motion.svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3.2" strokeLinecap="round" strokeLinejoin="round" exit={{ opacity: 0 }}>
              <motion.path d="M5 12.5l4.5 4.5L19 7.5" initial={{ pathLength: 0 }} animate={{ pathLength: 1 }} transition={{ duration: 0.32, delay: 0.06, ease: "easeOut" }} />
            </motion.svg>
          </>
        )}
      </AnimatePresence>
    </span>
  );
}

export function Single({ q, value, onChange }: { q: SingleQuestion; value?: string; onChange: (v: string) => void }) {
  return (
    <div className="options">
      {normOptions(q.options).map((o) => {
        const on = value === o.value;
        return (
          <motion.button
            key={o.value}
            className={`option ${on ? "selected" : ""}`}
            whileTap={{ scale: 0.98 }}
            onClick={() => {
              haptic.select();
              onChange(o.value);
            }}
          >
            <span className="option-label">{o.label}</span>
            <Check on={on} />
          </motion.button>
        );
      })}
    </div>
  );
}

export function Multi({ q, value = [], onChange }: { q: MultiQuestion; value?: string[]; onChange: (v: string[]) => void }) {
  const options = normOptions(q.options);
  const [scope, animate] = useAnimate();
  const full = !!q.max && value.length >= q.max;

  const toggle = (v: string) => {
    const opt = options.find((o) => o.value === v)!;
    if (value.includes(v)) return onChange(value.filter((x) => x !== v));
    if (opt.exclusive) return onChange([v]);
    const next = value.filter((x) => !options.find((o) => o.value === x)?.exclusive);
    if (q.max && next.length >= q.max) {
      haptic.warn();
      animate(scope.current, { x: [0, -6, 6, -4, 4, 0] }, { duration: 0.4 });
      return;
    }
    onChange([...next, v]);
  };

  return (
    <div className="options" ref={scope}>
      {options.map((o) => {
        const on = value.includes(o.value);
        return (
          <motion.button
            key={o.value}
            className={`option ${on ? "selected" : ""} ${full && !on && !o.exclusive ? "dim" : ""}`}
            whileTap={{ scale: 0.98 }}
            onClick={() => {
              haptic.select();
              toggle(o.value);
            }}
          >
            <span className="option-label">{o.label}</span>
            <Check on={on} square />
          </motion.button>
        );
      })}
    </div>
  );
}
