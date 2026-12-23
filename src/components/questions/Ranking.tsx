import { Reorder } from "motion/react";
import { useEffect } from "react";
import { normOptions } from "../../../shared/logic";
import type { RankingQuestion } from "../../../shared/types";
import { haptic } from "../../lib/telegram";
import { Grip } from "../Icons";
import { spring } from "../ui";

export function Ranking({ q, value, onChange }: { q: RankingQuestion; value?: string[]; onChange: (v: string[]) => void }) {
  const options = normOptions(q.options);
  const order = value ?? options.map((o) => o.value);
  const label = (v: string) => options.find((o) => o.value === v)?.label ?? v;

  // The starting order is itself a valid answer.
  useEffect(() => {
    if (!value) onChange(order);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return (
    <div>
      <Reorder.Group
        axis="y"
        values={order}
        onReorder={(next) => {
          haptic.select();
          onChange(next);
        }}
        className="rank-list"
      >
        {order.map((v, i) => (
          <Reorder.Item
            key={v}
            value={v}
            className="rank-item"
            whileDrag={{ scale: 1.035, boxShadow: "var(--shadow-lg)", zIndex: 5, cursor: "grabbing" }}
            onDragStart={() => haptic.tap("light")}
            transition={spring}
          >
            <span className="rank-badge tabular">{i + 1}</span>
            <span className="rank-label">{label(v)}</span>
            <span className="rank-grip">
              <Grip />
            </span>
          </Reorder.Item>
        ))}
      </Reorder.Group>
      <p className="q-hint">Drag to reorder. Put the most important at the top.</p>
    </div>
  );
}
