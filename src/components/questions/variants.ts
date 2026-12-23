import type { Variants } from "motion/react";

/** Each question slides in as one piece in the direction of travel. Critically damped, so it stops without wobbling. */
export const stage: Variants = {
  enter: (dir: number) => ({ opacity: 0, x: dir * 40 }),
  center: {
    opacity: 1,
    x: 0,
    transition: { type: "spring", stiffness: 240, damping: 30, mass: 0.9 },
  },
  exit: (dir: number) => ({ opacity: 0, x: dir * -40, transition: { duration: 0.22, ease: [0.4, 0, 0.2, 1] } }),
};
