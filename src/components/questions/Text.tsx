import { motion } from "motion/react";
import { useLayoutEffect, useRef } from "react";
import type { TextQuestion } from "../../../shared/types";

export function Text({ q, value = "", onChange }: { q: TextQuestion; value?: string; onChange: (v: string) => void }) {
  const ref = useRef<HTMLTextAreaElement>(null);
  const max = q.maxLength ?? 2000;

  useLayoutEffect(() => {
    const el = ref.current!;
    el.style.height = "auto";
    el.style.height = `${Math.max(150, el.scrollHeight + 2)}px`;
  }, [value]);

  return (
    <div>
      <textarea
        ref={ref}
        className="text-input"
        value={value}
        maxLength={max}
        placeholder={q.placeholder ?? "Type your answer…"}
        onChange={(e) => onChange(e.target.value)}
      />
      <motion.div className="text-meta tabular" animate={{ opacity: value.length > max * 0.7 ? 1 : 0.6 }}>
        {value.length} / {max}
      </motion.div>
    </div>
  );
}
