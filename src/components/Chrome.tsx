import { AnimatePresence, motion, useDragControls } from "motion/react";
import type { ReactNode } from "react";
import { haptic, useBackButton } from "../lib/telegram";
import { Chart, Inbox } from "./Icons";
import { spring } from "./ui";

export function Ambient() {
  return (
    <div className="ambient" aria-hidden>
      <div className="blob b1" />
      <div className="blob b2" />
      <div className="blob b3" />
      <div className="grain" />
    </div>
  );
}

export type Tab = "surveys" | "results";

export function TabBar({ tab, onChange }: { tab: Tab; onChange: (t: Tab) => void }) {
  const items: { id: Tab; label: string; icon: ReactNode }[] = [
    { id: "surveys", label: "Surveys", icon: <Inbox /> },
    { id: "results", label: "Results", icon: <Chart /> },
  ];
  return (
    <motion.nav className="tabbar" initial={{ opacity: 0, y: 30 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: 30 }} transition={spring}>
      {items.map((it) => (
        <motion.button
          key={it.id}
          className={`tab ${tab === it.id ? "active" : ""}`}
          whileTap={{ scale: 0.95 }}
          onClick={() => {
            if (tab !== it.id) haptic.select();
            onChange(it.id);
          }}
        >
          {tab === it.id && <motion.span layoutId="tab-pill" className="tab-pill" transition={spring} />}
          {it.icon}
          <span>{it.label}</span>
        </motion.button>
      ))}
    </motion.nav>
  );
}

export function Sheet({ open, onClose, children }: { open: boolean; onClose: () => void; children: ReactNode }) {
  const controls = useDragControls();
  useBackButton(open ? onClose : null);
  return (
    <AnimatePresence>
      {open && (
        <>
          <motion.div key="backdrop" className="sheet-backdrop" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={{ duration: 0.3 }} onClick={onClose} />
          <motion.div
            key="sheet"
            className="sheet"
            role="dialog"
            initial={{ y: "100%" }}
            animate={{ y: 0 }}
            exit={{ y: "100%" }}
            transition={{ type: "spring", stiffness: 330, damping: 36 }}
            drag="y"
            dragListener={false}
            dragControls={controls}
            dragConstraints={{ top: 0, bottom: 0 }}
            dragElastic={{ top: 0.04, bottom: 0.7 }}
            onDragEnd={(_, info) => {
              if (info.offset.y > 110 || info.velocity.y > 600) onClose();
            }}
          >
            <div className="sheet-grab" onPointerDown={(e) => controls.start(e)}>
              <div className="sheet-handle" />
            </div>
            <div className="sheet-body">{children}</div>
          </motion.div>
        </>
      )}
    </AnimatePresence>
  );
}
