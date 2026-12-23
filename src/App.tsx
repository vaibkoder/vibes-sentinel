import { AnimatePresence, motion } from "motion/react";
import { useCallback, useEffect, useState, type ReactNode } from "react";
import type { ListResponse } from "../shared/types";
import { ApiError, api, openSurveyId } from "./lib/api";
import { forgetIfNotIssued } from "./lib/token";
import { inTelegram, startParam } from "./lib/telegram";
import { Ambient, TabBar, type Tab } from "./components/Chrome";
import { Home, ResultsList } from "./components/Home";
import { ResultsView } from "./components/Results";
import { Message, SurveyFlow } from "./components/SurveyFlow";
import { BrowserBack, screen } from "./components/ui";

type Route = { name: "home" } | { name: "survey"; id: string } | { name: "results"; id: string };

// startapp=<id> opens a survey; startapp=r-<id> opens its results.
function initialRoute(): Route {
  if (!startParam) return { name: "home" };
  return startParam.startsWith("r-") ? { name: "results", id: startParam.slice(2) } : { name: "survey", id: startParam };
}

export function App() {
  return openSurveyId ? <SharedLinkApp id={openSurveyId} /> : <GroupApp />;
}

/** The shared link (/s/<id>): one survey in any browser, no sign-in, and only its own results. */
function SharedLinkApp({ id }: { id: string }) {
  const [route, setRoute] = useState<"survey" | "results">("survey");
  return (
    <>
      <Ambient />
      <BrowserBack />
      <AnimatePresence mode="wait">
        {route === "survey" ? (
          <SurveyFlow key="survey" id={id} tier="open" onResults={() => setRoute("results")} />
        ) : (
          <ResultsView key="results" id={id} tiers={["open"]} onExit={() => setRoute("survey")} />
        )}
      </AnimatePresence>
    </>
  );
}

/** The Telegram Mini App for verified group members. */
function GroupApp() {
  const [route, setRoute] = useState<Route>(initialRoute);
  const [tab, setTab] = useState<Tab>(() => (initialRoute().name === "results" ? "results" : "surveys"));
  const [list, setList] = useState<ListResponse | null>(null);
  const [error, setError] = useState<string | null>(null);

  const refresh = useCallback(() => {
    api.list().then((l) => {
      for (const s of l.surveys) forgetIfNotIssued(s.id, s.issued);
      setList(l);
    }, (e) => setError(e instanceof ApiError ? e.code : "network"));
  }, []);

  useEffect(() => {
    if (route.name === "home") refresh();
  }, [route.name, refresh]);

  const home = () => setRoute({ name: "home" });
  const switchTab = (t: Tab) => {
    if (t !== tab && window.scrollY > 0) window.scrollTo({ top: 0 });
    setTab(t);
  };

  if (!inTelegram && !import.meta.env.DEV) {
    return (
      <>
        <Ambient />
        <Message title="Open in Telegram" body="This only works inside Telegram. Open it from the link in your group." />
      </>
    );
  }

  return (
    <>
      <Ambient />
      <BrowserBack />
      <AnimatePresence mode="wait">
        {route.name === "home" &&
          (error && !list ? (
            <Message key="err" title={error === "not_member" ? "Members only" : "Couldn’t connect"} body={error === "not_member" ? "These surveys are only for members of the group." : "Check your connection and reopen the app."} />
          ) : !list ? (
            <motion.main key="loading" className="page centered" {...screen}>
              <span className="spinner delayed" style={{ color: "var(--text-3)" }} />
            </motion.main>
          ) : (
            <motion.div key="home" className="tabs" {...screen}>
              <TabPanel active={tab === "surveys"}>
                <Home data={list} onOpen={(id) => setRoute({ name: "survey", id })} />
              </TabPanel>
              <TabPanel active={tab === "results"}>
                <ResultsList data={list} onOpen={(id) => setRoute({ name: "results", id })} />
              </TabPanel>
            </motion.div>
          ))}
        {route.name === "survey" && (
          <SurveyFlow
            key={`survey-${route.id}`}
            id={route.id}
            onExit={home}
            onResults={() => {
              setTab("results");
              setRoute({ name: "results", id: route.id });
            }}
          />
        )}
        {route.name === "results" && <ResultsView key={`results-${route.id}`} id={route.id} onExit={home} />}
      </AnimatePresence>
      <AnimatePresence>{route.name === "home" && list && <TabBar key="tabbar" tab={tab} onChange={switchTab} />}</AnimatePresence>
    </>
  );
}

/** Both tabs stay mounted and simply cross-fade, so switching never rebuilds (and re-animates) a screen. */
function TabPanel({ active, children }: { active: boolean; children: ReactNode }) {
  return (
    <motion.div
      className={`tab-panel ${active ? "" : "inactive"}`}
      initial={false}
      animate={{ opacity: active ? 1 : 0 }}
      transition={{ duration: 0.2, ease: "easeOut" }}
      aria-hidden={!active}
      inert={!active}
    >
      {children}
    </motion.div>
  );
}
