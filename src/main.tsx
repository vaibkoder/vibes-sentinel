import "@fontsource-variable/inter";
import "./styles.css";
import { MotionConfig } from "motion/react";
import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { App } from "./App";
import { initTelegram } from "./lib/telegram";

initTelegram();

// Wait (briefly) for the font so the first screen doesn't reflow when it swaps in.
const fontReady = Promise.race([document.fonts.load('600 1em "Inter Variable"'), new Promise((r) => setTimeout(r, 700))]);

fontReady.finally(() =>
  createRoot(document.getElementById("root")!).render(
    <StrictMode>
      <MotionConfig reducedMotion="user">
        <App />
      </MotionConfig>
    </StrictMode>,
  ),
);
