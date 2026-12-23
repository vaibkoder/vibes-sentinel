import { motion } from "motion/react";
import type { ScaleQuestion } from "../../../shared/types";
import { haptic } from "../../lib/telegram";
import { spring } from "../ui";

export function Scale({ q, value, onChange }: { q: ScaleQuestion; value?: number; onChange: (v: number) => void }) {
  const values = Array.from({ length: q.max - q.min + 1 }, (_, i) => q.min + i);
  return (
    <div>
      <div className={`scale ${values.length > 7 ? "dense" : ""}`} style={{ gridTemplateColumns: `repeat(${values.length}, 1fr)` }}>
        {values.map((v) => {
          const on = value === v;
          return (
            <motion.button
              key={v}
              className={`scale-item ${on ? "selected" : ""}`}
              whileTap={{ scale: 0.92 }}
              onClick={() => {
                haptic.select();
                onChange(v);
              }}
              aria-pressed={on}
            >
              {on && <motion.span layoutId={`scale-${q.id}`} className="scale-pill" transition={spring} />}
              <span className="scale-num tabular">{v}</span>
            </motion.button>
          );
        })}
      </div>
      {(q.minLabel || q.maxLabel) && (
        <div className="scale-labels">
          <span>{q.minLabel}</span>
          <span>{q.maxLabel}</span>
        </div>
      )}
    </div>
  );
}
