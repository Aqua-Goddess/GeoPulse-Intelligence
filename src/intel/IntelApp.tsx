// GeoPulse Intelligence: government-facing desktop app shell.
import { lazy, Suspense } from "react";
import type { Crash } from "../data/aggregate";
import type { Meta } from "../data/useData";
import { Icon, Logo } from "../ds/icons";
import { StateMessage } from "../ds/components";
import { KEYS, useLocal, type CommunityReport } from "../store/local";
import { IntelProvider, type Screen } from "./state";
import SafetyMap from "./SafetyMap";
import ErrorBoundary from "../ds/ErrorBoundary";
import { backendReady } from "../services/backend";

const Overview = lazy(() => import("./Overview"));
const Analysis = lazy(() => import("./Analysis"));
const Investigations = lazy(() => import("./Investigations"));
const Community = lazy(() => import("./Community"));
const Monitor = lazy(() => import("./Monitor"));
const Reports = lazy(() => import("./Reports"));
const DataMethod = lazy(() => import("./DataMethod"));

const NAV: [Screen, string, (p: { size?: number }) => JSX.Element][] = [
  ["overview", "Overview", Icon.overview], ["map", "Safety Map", Icon.map], ["analysis", "Analysis", Icon.analysis],
  ["investigations", "Investigations", Icon.investigations], ["community", "Community observations", Icon.community], ["reports", "Reports", Icon.reports], ["data", "Data & Methodology", Icon.data],
];

export default function IntelApp({ crashes, meta, route }: { crashes: Crash[]; meta: Meta; route: string[] }) {
  const screen = (NAV.find(([k]) => k === route[0])?.[0] ?? "map") as Screen;
  const [reports] = useLocal<CommunityReport[]>(KEYS.reports, []);
  const pending = reports.filter((r) => r.status === "Pending review").length;
  document.title = `GeoPulse Intelligence · ${NAV.find(([k]) => k === screen)![1]}`;
  return (
    <IntelProvider crashes={crashes} meta={meta}>
      <div className="shell">
        <nav className="rail" aria-label="GeoPulse Intelligence">
          <a className="brand" href="#/" aria-label="GeoPulse home: switch experience"><Logo /></a>
          {NAV.map(([k, name, Ic]) => (
            <a key={k} className="navbtn" href={`#/intel/${k}`} aria-current={screen === k ? "page" : undefined} aria-label={name}>
              <Ic size={20} /><span className="tip">{name}</span>
              {k === "community" && !backendReady && pending > 0 && <span className="dot" aria-label={`${pending} pending`}>{pending}</span>}
            </a>
          ))}
          <div className="spacer" />
          {import.meta.env.VITE_INTEL_ONLY !== "1" && <a className="navbtn" href="#/navigate/map" aria-label="Open GeoPulse Navigate"><Icon.phone size={20} /><span className="tip">Open GeoPulse Navigate</span></a>}
        </nav>
        <main className="main" id="main"><ErrorBoundary key={screen}>
          {screen === "map" ? <SafetyMap /> : (
            <Suspense fallback={<div className="page"><StateMessage kind="loading" /></div>}>
              <div className="scroll">
                {screen === "overview" && <Overview />}
                {screen === "analysis" && <Analysis sub={route[1]} />}
                {screen === "investigations" && <Investigations openId={route[1]} />}
                {screen === "community" && (backendReady ? <Monitor /> : <Community />)}
                {screen === "reports" && <Reports />}
                {screen === "data" && <DataMethod />}
              </div>
            </Suspense>
          )}
        </ErrorBoundary></main>
      </div>
    </IntelProvider>
  );
}
