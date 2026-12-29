// Entry point: an experience switcher for the two GeoPulse products, sharing one data layer.
import { lazy, Suspense, useEffect, useState } from "react";
import { Logo } from "./ds/icons";
import { StateMessage, fmt } from "./ds/components";
import { useData } from "./data/useData";
import { backendReady } from "./services/backend";

const IntelApp = lazy(() => import("./intel/IntelApp"));
const NavigateApp = lazy(() => import("./navigate/NavigateApp"));
const CommandApp = lazy(() => import("./command/CommandApp"));
// Mobile build (VITE_MOBILE=1): the public app only; Intelligence and Command are not reachable from it.
const MOBILE = import.meta.env.VITE_MOBILE === "1";
if (MOBILE) document.documentElement.classList.add("mobile");
// Intelligence-only build (VITE_INTEL_ONLY=1): every link opens GeoPulse Intelligence.
const INTEL_ONLY = import.meta.env.VITE_INTEL_ONLY === "1";
const parse = () => { const [, app = "", ...rest] = location.hash.replace(/^#/, "").split("/"); return { app, rest }; };

export default function App() {
  const [h, setH] = useState(parse());
  useEffect(() => { const f = () => setH(parse()); addEventListener("hashchange", f); return () => removeEventListener("hashchange", f); }, []);
  const data = useData();
  if (data.status === "loading") return <div className="page"><StateMessage kind="loading" /></div>;
  if (data.status === "error") return <div className="page"><StateMessage kind="error">{data.message} Reload to try again.</StateMessage></div>;
  return (
    <Suspense fallback={<div className="page"><StateMessage kind="loading" /></div>}>
      {INTEL_ONLY ? <IntelApp crashes={data.crashes} meta={data.meta} route={h.app === "intel" ? h.rest : []} />
        : MOBILE ? <NavigateApp crashes={data.crashes} meta={data.meta} route={h.app === "navigate" ? h.rest : ["journey"]} />
        : h.app === "intel" ? <IntelApp crashes={data.crashes} meta={data.meta} route={h.rest} />
        : h.app === "navigate" ? <NavigateApp crashes={data.crashes} meta={data.meta} route={h.rest} />
        : h.app === "command" ? <CommandApp crashes={data.crashes} />
        : <Launcher total={data.crashes.length} />}
    </Suspense>
  );
}

function Launcher({ total }: { total: number }) {
  return (
    <div className="launcher">
      <header><Logo /><span>GeoPulse</span></header>
      <h1>Mapping safety. Enabling accountability.</h1>
      <p className="lede">{backendReady ? "A participatory geospatial intelligence platform connecting citizens, communities and public authorities, built on " : "Road safety evidence built on "}{fmt(total)} police-reported injury crashes in Tel&nbsp;Aviv‑Yafo, 2020–2024 (Central Bureau of Statistics).</p>
      <div className={backendReady ? "choices three" : "choices"}>
        <a className="choice" href="#/intel/map">
          <span className="label">Intervention · for road safety authorities · desktop</span>
          <strong>GeoPulse Intelligence</strong>
          <span>Explore patterns, investigate locations, compare, annotate, review citizen reports and produce sourced reports.</span>
          <span className="go">Open Intelligence →</span>
        </a>
        <a className="choice" href="#/navigate/map">
          <span className="label">Awareness · for everyday road users · mobile first</span>
          <strong>GeoPulse Navigate</strong>
          <span>See where injury crashes have been recorded before you travel on foot, by bike or by car, preview a route, and report a road hazard.</span>
          <span className="go">Open Navigate →</span>
        </a>
        {backendReady && <a className="choice" href="#/navigate/civic">
          <span className="label">Accountability · for communities · mobile first</span>
          <strong>GeoPulse Civic</strong>
          <span>Follow reported road issues from verification to resolution, confirm hazards that persist, and confirm or dispute fixes.</span>
          <span className="go">Open Civic →</span>
        </a>}
      </div>
      <p className="foot">Independent research prototype by Ranjana Majumdar. Not commissioned or endorsed by SAInnovation, any government body, Google or Waze. {backendReady ? "Historical police records plus hazard reports from GeoPulse users, kept separate. No predictions; reports cover only what users send, not all incidents." : "Historical records only: no predictions, no live data."}</p>
    </div>
  );
}
