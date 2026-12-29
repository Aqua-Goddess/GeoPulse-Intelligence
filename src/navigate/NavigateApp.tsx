// GeoPulse Navigate: public, mobile-first. Pre-journey awareness from recorded injury crashes, plus reviewed community reports when a backend is configured. No predictions.
import { useEffect, useMemo, useRef, useState } from "react";
import type { Map as MLMap } from "maplibre-gl";
import maplibregl from "maplibre-gl";
import { applyFilters, crashesNearRoute, countBy, DEFAULT_FILTERS, recordsAt, share, toFeatures, type Crash, type Filters } from "../data/aggregate";
import type { Meta } from "../data/useData";
import { Icon, Logo } from "../ds/icons";
import { MyMapsExport } from "../ds/MyMapsExport";
import { GoogleView, MapCross, visibleCentre } from "./GoogleView";
import { CORRIDOR_M, Journey, type Progress } from "./journey";
// Mobile (public) build: no stand-alone safety map; crashes appear only along a planned route.
const MOBILE = import.meta.env.VITE_MOBILE === "1";
import { journeyPicking } from "./mapPlanner";
import { CivicDetail, CivicList, useCivic } from "./civic";
import type { CivicIssue } from "../services/backend";
import { ConnectedReportFlow, IncidentSheet, MyReports, statusClass, useIncidents } from "./live";
import { backendReady, type PublicIncident } from "../services/backend";
import type { Sev } from "../data/aggregate";
import { fmt, StateMessage } from "../ds/components";
import { NO_MAP_MESSAGE, webglAvailable, addCrashLayers, createMap, safeRemove, nearbyStreetNames, setCrashData, setSelected, SEV_HEX, TA_BOUNDS } from "../map/mapCore";
import { googleMapsUrl, searchPlaces, type Place, type Route } from "../services/geo";
import { HAZARDS, KEYS, nowIso, uid, useLocal, type CommunityReport, type HazardCategory } from "../store/local";

type Tab = "map" | "journey" | "report" | "civic" | "saved" | "about";
type View = { kind: "junction" | "crash"; key: string; lat: number; lon: number; names: string[] };
const VIEWS: Record<string, Filters> = {
  all: DEFAULT_FILTERS,
  serious: { ...DEFAULT_FILTERS, severities: ["1", "2"] },
  pedestrian: { ...DEFAULT_FILTERS, type: "1" },
};
const VIEW_NAME: Record<string, string> = { all: "All injury crashes", serious: "Serious injuries", pedestrian: "Pedestrians hit" };

export default function NavigateApp({ crashes, meta, route }: { crashes: Crash[]; meta: Meta; route: string[] }) {
  const tab = (["map", "journey", "report", "civic", "saved", "about"].includes(route[0]) ? route[0] : MOBILE ? "journey" : "map") as Tab;
  const el = useRef<HTMLDivElement>(null); const mapRef = useRef<MLMap | null>(null);
  const [ready, setReady] = useState(false);
  const [viewKey, setViewKey] = useState<keyof typeof VIEWS>("all");
  const [view, setView] = useState<View | null>(null);
  const [fromJourney, setFromJourney] = useState(false);
  useEffect(() => { if (!view) setFromJourney(false); }, [view]);
  const [routeLine, setRouteLine] = useState<Route | null>(null);
  const [me, setMe] = useState<Place | null>(null);
  const [geoMsg, setGeoMsg] = useState("");
  const [basemap, setBasemap] = useLocal<"geopulse" | "google">("navigate-basemap", "geopulse");
  const [layers, setLayers] = useLocal("navigate-layers", { sev: { "1": true, "2": true, "3": true } as Record<Sev, boolean>, density: true, incidents: true, test: false });
  const [layersOpen, setLayersOpen] = useState(false);
  const [incident, setIncident] = useState<PublicIncident | null>(null);
  const [progress, setProgress] = useState<Progress>(null);
  const live = useIncidents(layers.test);
  const civic = useCivic(layers.test);
  const [civicSel, setCivicSel] = useState<CivicIssue | null>(null);
  const [noMap, setNoMap] = useState(false);
  const [collapsed, setCollapsed] = useState(false);
  const [lgPos, setLgPos] = useState<{ x: number; y: number } | null>(null); // legend position after the user drags it
  const lgDrag = useRef<{ px: number; py: number; x: number; y: number; moved: boolean } | null>(null);
  useEffect(() => setCollapsed(false), [tab, view, incident, civicSel]);
  const rows = useMemo(() => applyFilters(crashes, { ...VIEWS[viewKey], severities: VIEWS[viewKey].severities.filter((k) => layers.sev[k as Sev]) }), [crashes, layers.sev, viewKey]);
  const fc = useMemo(() => toFeatures(!MOBILE ? rows : routeLine ? crashesNearRoute(rows, routeLine.line, CORRIDOR_M) : []), [rows, routeLine]);

  useEffect(() => {
    const narrow = innerWidth < 760 || document.documentElement.classList.contains("mobile");
    if (!webglAvailable()) { setNoMap(true); return; }
    const map = createMap(el.current!, { padding: narrow ? { top: 64, bottom: 330, left: 16, right: 16 } : { top: 40, bottom: 40, left: 440, right: 40 } });
    document.title = "GeoPulse Navigate · Tel Aviv-Yafo";
    mapRef.current = map;
    map.on("load", () => {
      if (mapRef.current !== map) return; // a discarded map (StrictMode remount) finished loading late
      addCrashLayers(map, fc, "public");
      // public view: density first; individual places appear when zoomed in; no cluster badges
      // (mobile shows only the route's crashes, so it keeps cluster counts and dots at every zoom)
      if (!MOBILE) {
        for (const id of ["gp-clusters", "gp-cluster-count"]) map.setLayoutProperty(id, "visibility", "none");
        for (const id of ["gp-junctions", "gp-junction-count", "gp-points"]) map.setLayerZoomRange(id, 14, 24);
      }
      map.addSource("gp-route", { type: "geojson", data: { type: "FeatureCollection", features: [] } });
      map.addLayer({ id: "gp-route", type: "line", source: "gp-route", paint: { "line-color": "#c2812f", "line-width": 5, "line-opacity": 0.9 }, layout: { "line-cap": "round", "line-join": "round" } }, "gp-junctions");
      map.addSource("gp-pins", { type: "geojson", data: { type: "FeatureCollection", features: [] } });
      map.addLayer({ id: "gp-pins", type: "circle", source: "gp-pins", paint: { "circle-radius": 7, "circle-color": ["match", ["get", "role"], "me", "#d0cec5", "#c2812f"], "circle-stroke-color": "#0b0c0a", "circle-stroke-width": 2 } });
      map.addSource("gp-route-passed", { type: "geojson", data: { type: "FeatureCollection", features: [] } });
      map.addLayer({ id: "gp-route-passed", type: "line", source: "gp-route-passed", paint: { "line-color": "#8d8b80", "line-width": 5 }, layout: { "line-cap": "round" } }, "gp-junctions");
      // Reported incidents: ochre "!" markers, visually separate from the blue historical severity ramp
      map.addSource("gp-incidents", { type: "geojson", data: { type: "FeatureCollection", features: [] } });
      map.addLayer({ id: "gp-incidents", type: "circle", source: "gp-incidents", paint: {
        "circle-radius": ["case", ["get", "faded"], 7, 11],
        "circle-color": ["match", ["get", "cls"], "verified", "#c2812f", "resolved", "#474c3f", "#0b0c0a"],
        "circle-stroke-color": ["match", ["get", "cls"], "verified", "#0b0c0a", "rejected", "#8d8b80", "resolved", "#b9b7ac", "#c2812f"],
        "circle-stroke-width": ["match", ["get", "cls"], "pending", 3, 2], "circle-opacity": ["case", ["get", "faded"], 0.6, 1], "circle-stroke-opacity": ["case", ["get", "faded"], 0.6, 1] } });
      map.addLayer({ id: "gp-incidents-glyph", type: "symbol", source: "gp-incidents", layout: { "text-field": ["case", ["get", "test"], "T", ["==", ["get", "cls"], "resolved"], "✓", "!"], "text-font": ["Noto Sans Bold"], "text-size": ["case", ["get", "faded"], 10, 14], "text-allow-overlap": true },
        paint: { "text-color": ["match", ["get", "cls"], "verified", "#0b0c0a", "rejected", "#8d8b80", "#d0cec5"] } });
      // Civic issues: shown only on the Civic tab, ringed by resolution so open and resolved read apart
      map.addSource("gp-civic", { type: "geojson", data: { type: "FeatureCollection", features: [] } });
      map.addLayer({ id: "gp-civic", type: "circle", source: "gp-civic", layout: { visibility: "none" }, paint: {
        "circle-radius": ["case", ["get", "sel"], 13, 10], "circle-color": ["case", ["get", "resolved"], "#474c3f", "#0b0c0a"],
        "circle-stroke-color": ["case", ["get", "resolved"], "#8fc49a", ["get", "disputed"], "#e8957d", "#c2812f"], "circle-stroke-width": ["case", ["get", "sel"], 4, 2.5] } });
      map.addLayer({ id: "gp-civic-glyph", type: "symbol", source: "gp-civic", layout: { visibility: "none", "text-field": ["case", ["get", "test"], "T", ["get", "resolved"], "✓", "!"], "text-font": ["Noto Sans Bold"], "text-size": 13, "text-allow-overlap": true }, paint: { "text-color": "#d0cec5" } });
      map.addSource("gp-me", { type: "geojson", data: { type: "FeatureCollection", features: [] } });
      map.addLayer({ id: "gp-me", type: "circle", source: "gp-me", paint: { "circle-radius": 8, "circle-color": "#d0cec5", "circle-stroke-color": "#2370cd", "circle-stroke-width": 3 } });
      setReady(true);
      map.on("click", (e) => {
        if (journeyPicking.current) return; // the journey planner is placing points
        const civ = map.getLayer("gp-civic") && map.getLayoutProperty("gp-civic", "visibility") === "visible" ? map.queryRenderedFeatures(e.point, { layers: ["gp-civic"] })[0] : undefined;
        if (civ) { setCivicSel(JSON.parse(civ.properties.json)); return; }
        const inc = map.queryRenderedFeatures(e.point, { layers: ["gp-incidents"] })[0];
        if (inc) { setIncident(JSON.parse(inc.properties.json)); return; }
        const f = map.queryRenderedFeatures(e.point, { layers: ["gp-junctions", "gp-points"] })[0];
        if (!f) return;
        const [lon, lat] = (f.geometry as GeoJSON.Point).coordinates;
        setView({ kind: f.properties.kind, key: String(f.properties.key), lat, lon, names: nearbyStreetNames(map, { lng: lon, lat }) });
      });
      // Hover tooltips (mouse only; on touch the legend explains the marks and a tap opens details).
      const tip = new maplibregl.Popup({ closeButton: false, closeOnClick: false, className: "gp-tip", offset: 12 });
      const SEVW: Record<number, string> = { 1: "Fatal", 2: "Severe", 3: "Light" };
      map.on("mousemove", (e) => {
        const f = map.queryRenderedFeatures(e.point, { layers: ["gp-incidents", "gp-junctions", "gp-points", "gp-clusters"].filter((l) => map.getLayer(l)) })[0];
        map.getCanvas().style.cursor = f && f.layer.id !== "gp-clusters" ? "pointer" : "";
        if (!f) { tip.remove(); return; }
        const p = f.properties ?? {};
        const text = f.layer.id === "gp-incidents" ? `Report to GeoPulse (${p.test ? "TEST" : p.cls}) · click for details`
          : f.layer.id === "gp-junctions" ? `Junction · ${p.count} recorded injury crashes, 2020–2024 · click for details`
          : f.layer.id === "gp-points" ? `${SEVW[p.sev] ?? ""} injury crash · click for details`
          : `${p.point_count} crashes in this area · zoom in to see them`;
        tip.setLngLat(e.lngLat).setText(text).addTo(map);
      });
      map.getCanvas().addEventListener("mouseleave", () => tip.remove());
    });
    return () => { setReady(false); mapRef.current = null; safeRemove(map); };
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { if (ready && mapRef.current) setCrashData(mapRef.current, fc); }, [fc, ready]);
  useEffect(() => { const m = mapRef.current; if (ready && m) m.setLayoutProperty("gp-density", "visibility", layers.density ? "visible" : "none"); }, [layers.density, ready]);
  useEffect(() => {
    const m = mapRef.current; if (!ready || !m) return;
    const list = layers.incidents ? live.list.filter((i) => i.incident !== "cleared") : []; // a cleared hazard leaves the public map; the reporter still sees it in My reports
    (m.getSource("gp-incidents") as maplibregl.GeoJSONSource).setData({ type: "FeatureCollection", features: list.map((i) => ({ type: "Feature", properties: { cls: statusClass(i), faded: i.verification === "nullified" || i.verification === "expired_unverified" || i.incident === "cleared", test: i.is_test, json: JSON.stringify(i) }, geometry: { type: "Point", coordinates: [i.lon, i.lat] } })) });
  }, [live.list, layers.incidents, ready]);
  useEffect(() => {
    const m = mapRef.current; if (!ready || !m) return;
    const on = tab === "civic";
    for (const id of ["gp-civic", "gp-civic-glyph"]) m.setLayoutProperty(id, "visibility", on ? "visible" : "none");
    for (const id of ["gp-incidents", "gp-incidents-glyph"]) m.setLayoutProperty(id, "visibility", on ? "none" : "visible"); // one community layer at a time
    (m.getSource("gp-civic") as maplibregl.GeoJSONSource).setData({ type: "FeatureCollection", features: civic.list.map((i) => ({ type: "Feature", properties: { resolved: i.resolution === "resolved", disputed: i.resolution === "disputed", test: i.is_test, sel: civicSel?.id === i.id, json: JSON.stringify(i) }, geometry: { type: "Point", coordinates: [i.lon, i.lat] } })) });
  }, [civic.list, civicSel, tab, ready]);
  useEffect(() => {
    const m = mapRef.current; if (!ready || !m) return;
    (m.getSource("gp-me") as maplibregl.GeoJSONSource).setData({ type: "FeatureCollection", features: progress ? [{ type: "Feature", properties: {}, geometry: { type: "Point", coordinates: [progress.lon, progress.lat] } }] : [] });
    let passed: [number, number][] = [];
    if (progress && routeLine) { let run = 0; passed = [routeLine.line[0]]; for (let i = 1; i < routeLine.line.length; i++) { const [a, b] = [routeLine.line[i - 1], routeLine.line[i]]; const d = Math.hypot((b[0] - a[0]) * 94300, (b[1] - a[1]) * 111200); if (run + d > progress.along) { const t = (progress.along - run) / (d || 1); passed.push([a[0] + t * (b[0] - a[0]), a[1] + t * (b[1] - a[1])]); break; } run += d; passed.push(b); } }
    (m.getSource("gp-route-passed") as maplibregl.GeoJSONSource).setData({ type: "FeatureCollection", features: passed.length > 1 ? [{ type: "Feature", properties: {}, geometry: { type: "LineString", coordinates: passed } }] : [] });
    if (progress) m.easeTo({ center: [progress.lon, progress.lat], duration: 400 });
  }, [progress, routeLine, ready]);
  useEffect(() => { const m = mapRef.current; if (!ready || !m) return; setSelected(m, view); if (view) m.easeTo({ center: [view.lon, view.lat], zoom: Math.max(m.getZoom(), 15.5), padding: { top: 0, bottom: 300, left: 0, right: 0 }, duration: 450 }); }, [view, ready]);
  useEffect(() => {
    const m = mapRef.current; if (!ready || !m) return;
    (m.getSource("gp-route") as maplibregl.GeoJSONSource | undefined)?.setData({ type: "FeatureCollection", features: routeLine ? [{ type: "Feature", properties: {}, geometry: { type: "LineString", coordinates: routeLine.line } }] : [] });
    if (routeLine) { const b = new maplibregl.LngLatBounds(); routeLine.line.forEach((c) => b.extend(c)); const sheetH = document.querySelector(".sheet")?.getBoundingClientRect().height ?? 280; // fit the route into the map left visible above the sheet
      m.fitBounds(b, { padding: { top: 90, bottom: Math.min(sheetH + 60, m.getContainer().clientHeight - 160), left: 40, right: 40 }, maxZoom: 16, duration: 500 }); }
  }, [routeLine, ready]);
  const setPins = (pins: { lat: number; lon: number; role: string }[]) => { const m = mapRef.current; if (m?.getSource("gp-pins")) (m.getSource("gp-pins") as maplibregl.GeoJSONSource).setData({ type: "FeatureCollection", features: pins.map((p) => ({ type: "Feature", properties: { role: p.role }, geometry: { type: "Point", coordinates: [p.lon, p.lat] } })) }); };
  const locate = () => {
    if (!navigator.geolocation) return setGeoMsg("Location is not available in this browser.");
    setGeoMsg("Waiting for your permission…");
    navigator.geolocation.getCurrentPosition((p) => {
      const pl = { name: "My location", lat: p.coords.latitude, lon: p.coords.longitude }; setMe(pl); setGeoMsg("Using your location on this device only; it is not stored or sent to GeoPulse.");
      setPins([{ ...pl, role: "me" }]); mapRef.current?.easeTo({ center: [pl.lon, pl.lat], zoom: 15 });
    }, () => setGeoMsg("Location permission was not given. You can still search for a place."), { enableHighAccuracy: false, timeout: 10000 });
  };
  const nav = (t: Tab) => { location.hash = `/navigate/${t}`; };

  return (
    <div className="nav-app">
      {noMap && <div className="map-fallback" role="status"><StateMessage kind="error" title="Map unavailable">{NO_MAP_MESSAGE}</StateMessage></div>}
      <div ref={el} className="nav-map" role="region" aria-label="Map of recorded injury crashes" hidden={basemap === "google"} />
      {basemap === "google" && <GoogleView fc={fc} selectedKey={view?.key} routeLine={routeLine} onPick={setView} />}
      <header className="nav-top">
        <a href="#/" className="nav-logo" aria-label="GeoPulse home"><Logo /></a>
        {tab === "map" && <PlaceSearch onPick={(p) => { setPins([{ ...p, role: "dest" }]); mapRef.current?.easeTo({ center: [p.lon, p.lat], zoom: 15.5, duration: 600 }); }} />}
        {tab !== "map" && <div className="nav-title">{{ journey: "Plan a journey", report: "Report a hazard", civic: "Community issues", saved: "My reports", about: "About this map" }[tab]}</div>}
      </header>
      {tab === "map" && (
        <div className="nav-fabs">
          <button className="fab gm-toggle" aria-pressed={basemap === "google"} aria-label={basemap === "google" ? "Switch to the GeoPulse map" : "Switch to Google Maps view"} onClick={() => setBasemap(basemap === "google" ? "geopulse" : "google")}><Icon.layers size={20} /><span>{basemap === "google" ? "GeoPulse" : "Google"}</span></button>
          <button className="fab" aria-label="Map layers" aria-expanded={layersOpen} onClick={() => setLayersOpen(!layersOpen)}><Icon.filter size={20} /></button>
          <button className="fab" aria-label="Show all of Tel Aviv-Yafo" hidden={basemap === "google"} onClick={() => mapRef.current?.fitBounds(TA_BOUNDS, { padding: 40 })}><Icon.home size={20} /></button>
          <button className="fab" aria-label="Use my location (asks permission)" onClick={locate} hidden={basemap === "google"}><Icon.locate size={20} /></button>
        </div>
      )}

      {tab === "map" && layersOpen && (
        <div className="nav-layers" role="dialog" aria-label="Map layers">
          <div className="label">Recorded crashes 2020–2024 (CBS)</div>
          {(["1", "2", "3"] as Sev[]).map((k) => <label key={k} className="check"><input type="checkbox" checked={layers.sev[k]} onChange={(e) => setLayers({ ...layers, sev: { ...layers.sev, [k]: e.target.checked } })} /><span className="sw" style={{ background: SEV_HEX[k] }} /><span>{{ "1": "Fatal", "2": "Severe injury", "3": "Light injury" }[k]}</span></label>)}
          <label className="check"><input type="checkbox" checked={layers.density} onChange={(e) => setLayers({ ...layers, density: e.target.checked })} /><span className="sw ramp" /><span>Concentration (density shading)</span></label>
          <p className="muted">Shading shows where recorded crashes cluster. It is not a risk rating or a statistical hotspot test.</p>
          <div className="label live-tag">Reported to GeoPulse (last 48 h)</div>
          {backendReady ? <>
            <label className="check"><input type="checkbox" checked={layers.incidents} onChange={(e) => setLayers({ ...layers, incidents: e.target.checked })} /><span className="sw inc">!</span><span>Community reports {live.state === "error" ? "(unavailable)" : live.state === "loading" ? "(loading…)" : `(${live.list.length})`}</span></label>
            <ul className="inc-key"><li><span className="sw inc pending">!</span>Plausible, not verified</li><li><span className="sw inc verified">!</span>Verified active</li><li><span className="sw inc rejected">!</span>Expired or nullified</li></ul>
            <label className="check"><input type="checkbox" checked={layers.test} onChange={(e) => setLayers({ ...layers, test: e.target.checked })} /><span className="sw inc">T</span><span>Test mode: show and send TEST reports</span></label>
          </> : <p className="muted">Shared reporting is not connected in this version.</p>}
        </div>
      )}
      {(tab === "map" || tab === "journey") && <details className="map-legend" style={lgPos ? { left: lgPos.x, top: lgPos.y } : undefined}>
        <summary title="Tap to open or close · drag to move it anywhere on the map"
          onPointerDown={(e) => { const el = e.currentTarget.parentElement!; lgDrag.current = { px: e.clientX, py: e.clientY, x: el.offsetLeft, y: el.offsetTop, moved: false }; e.currentTarget.setPointerCapture(e.pointerId); }}
          onPointerMove={(e) => { const d = lgDrag.current; if (!d) return; const dx = e.clientX - d.px, dy = e.clientY - d.py;
            if (!d.moved && Math.hypot(dx, dy) < 5) return; d.moved = true;
            const el = e.currentTarget.parentElement!, box = el.offsetParent as HTMLElement;
            setLgPos({ x: Math.max(0, Math.min(box.clientWidth - el.offsetWidth, d.x + dx)), y: Math.max(0, Math.min(box.clientHeight - el.offsetHeight, d.y + dy)) }); }}
          onPointerUp={() => { setTimeout(() => { lgDrag.current = null; }, 0); }}
          onClick={(e) => { if (lgDrag.current?.moved) e.preventDefault(); }}>Legend</summary>
        <ul>
          {tab === "journey" && <>
            <li><i className="lg-line" aria-hidden />Your route</li>
            <li><i className="lg-pin a" aria-hidden>A</i>Start (drag to move)</li>
            <li><i className="lg-pin" aria-hidden>B</i>Destination (drag to move)</li>
          </>}
          <li><i className="lg-dot" style={{ background: SEV_HEX[1], width: 13, height: 13 }} aria-hidden />Fatal crash</li>
          <li><i className="lg-dot" style={{ background: SEV_HEX[2], width: 10, height: 10 }} aria-hidden />Severe crash</li>
          <li><i className="lg-dot" style={{ background: SEV_HEX[3], width: 7, height: 7 }} aria-hidden />Light crash</li>
          <li><i className="lg-ring" aria-hidden>3</i>Junction: number of crashes</li>
          <li><i className="lg-inc" aria-hidden>!</i>Hazard reported to GeoPulse</li>
          <li><span className="ramp lg-ramp" aria-hidden />Brighter = more crashes nearby</li>
          {MOBILE && <li><i className="lg-ring" style={{ borderColor: "#5b604f", background: "#2a2e25" }} aria-hidden>12</i>Group of crashes: zoom in to see them</li>}
        </ul>
        <p>Injury crashes recorded 2020–2024 (CBS). Past records, not a safety rating. Tap a mark for details.</p>
      </details>}
      <section className={`sheet ${tab === "map" && !view && !incident ? "peek" : ""} ${collapsed ? "collapsed" : ""}`} aria-label="Details">
        <button className="handle-btn" aria-expanded={!collapsed} aria-label={collapsed ? "Expand panel" : "Collapse panel to see the map"} onClick={() => setCollapsed(!collapsed)}><span className="handle" aria-hidden /></button>
        {tab === "map" && incident && <IncidentSheet i={incident} onClose={() => setIncident(null)} />}
        {tab === "map" && !view && !incident && <MapHome viewKey={viewKey} setViewKey={setViewKey} rows={rows} geoMsg={geoMsg} onReport={() => nav("report")} />}
        {tab === "map" && view && <PlaceSheet view={view} crashes={crashes} meta={meta} onClose={() => setView(null)} onBack={fromJourney ? () => { setView(null); nav("journey"); } : undefined} />}
        {tab === "journey" && <Journey crashes={crashes} me={me} onLocate={locate} geoMsg={geoMsg} routeLine={routeLine} setRouteLine={(r, a, b) => { setRouteLine(r); setPins([...(a ? [{ ...a, role: "me" }] : []), ...(b ? [{ ...b, role: "dest" }] : [])]); }} onOpenPlace={(v) => { setView(v); setFromJourney(true); nav("map"); }} incidents={live.list} testMode={layers.test} onProgress={setProgress} PlaceSearch={PlaceSearch} map={ready ? mapRef.current : null} />}
        {MOBILE && (tab === "report" || tab === "saved") && <div className="sheet-body report-switch"><div className="seg" role="group" aria-label="Reports">
          <button aria-pressed={tab === "report"} onClick={() => { location.hash = "#/navigate/report"; }}>New report</button>
          <button aria-pressed={tab === "saved"} onClick={() => { location.hash = "#/navigate/saved"; }}>My reports</button></div></div>}
        {tab === "report" && (backendReady ? <ConnectedReportFlow map={mapRef.current} testMode={layers.test} /> : <ReportFlow map={mapRef.current} />)}
        {tab === "civic" && (civicSel ? <CivicDetail issue={civicSel} crashes={crashes} onBack={() => setCivicSel(null)} />
          : <CivicList state={civic} crashes={crashes} testMode={layers.test} onOpen={(i) => { setCivicSel(i); mapRef.current?.easeTo({ center: [i.lon, i.lat], zoom: 16.5 }); }} />)}
        {tab === "saved" && <MyReportsScreen />}
        {tab === "about" && <About meta={meta} total={crashes.length} />}
      </section>

      <nav className="tabbar" aria-label="GeoPulse Navigate">
        {([...(MOBILE ? [] : [["map", "Map", Icon.map]] as const), ["journey", "Journey", Icon.route], ["report", MOBILE ? "Reports" : "Report", Icon.flag], ["civic", "Civic", Icon.community], ...(MOBILE ? [] : [["saved", "My reports", Icon.reports]] as const), ["about", "About", Icon.info]] as const).map(([k, n, Ic]) => (
          <a key={k} href={`#/navigate/${k}`} aria-current={tab === k || (MOBILE && k === "report" && tab === "saved") ? "page" : undefined} onClick={() => { if (k !== "map") setView(null); setIncident(null); }}><Ic size={22} /><span>{n}</span></a>
        ))}
      </nav>
    </div>
  );
}

function MapHome({ viewKey, setViewKey, rows, geoMsg, onReport }: { viewKey: string; setViewKey: (k: keyof typeof VIEWS) => void; rows: Crash[]; geoMsg: string; onReport: () => void }) {
  return (
    <div className="sheet-body">
      <div className="seg-scroll" role="group" aria-label="What to show">
        {Object.keys(VIEWS).map((k) => <button key={k} className="chip" aria-pressed={viewKey === k} onClick={() => setViewKey(k as keyof typeof VIEWS)}>{VIEW_NAME[k]}</button>)}
      </div>
      <div className="legend-strip"><span className="ramp" aria-hidden /><span>Brighter = more injury crashes recorded nearby, 2020–2024</span></div>
      <p className="muted">{fmt(rows.length)} crashes · zoom in and tap a circle or dot to see what happened there. No highlight does not mean a place is safe.</p>
      {geoMsg && <p className="muted" role="status">{geoMsg}</p>}
      <button className="btn wide" onClick={onReport}><Icon.flag size={16} /> Report a road hazard</button>
    </div>
  );
}

function PlaceSheet({ view, crashes, meta, onClose, onBack }: { view: View; crashes: Crash[]; meta: Meta; onClose: () => void; onBack?: () => void }) {
  const recs = recordsAt(crashes, view.kind, view.key);
  const serious = recs.filter((r) => r.severity !== "3").length;
  const ped = recs.filter((r) => r.type === "1").length;
  const top = countBy(recs, (r) => r.type)[0];
  const name = view.names.length ? view.names.slice(0, 2).join(" & ") : view.kind === "junction" ? "Junction" : "Location";
  return (
    <div className="sheet-body">
      {onBack && <button className="btn ghost" style={{ justifySelf: "start" }} onClick={onBack}>← Back to journey</button>}
      <div className="sheet-head"><div><h2>{name}</h2><div className="muted">{view.names.length ? "Street names from OpenStreetMap" : "Street name not available"} · {view.kind === "junction" ? "junction" : "single crash"}</div></div>
        <button className="iconbtn" aria-label="Close" onClick={onClose}><Icon.close size={20} /></button></div>
      <div className="big-stat"><span className="v">{recs.length}</span><span>injury crash{recs.length === 1 ? "" : "es"} recorded here, 2020–2024</span></div>
      <ul className="facts">
        <li><b>{serious}</b> with a fatal or serious injury</li>
        <li><b>{ped}</b> involved a pedestrian being hit{recs.length ? ` (${share(ped, recs.length)}%)` : ""}</li>
        {top && <li>Most common: <b>{meta.labels.type[top[0]].toLowerCase()}</b></li>}
      </ul>
      <details className="why"><summary>Why is this place highlighted?</summary>
        <p>Police recorded {recs.length} injury crash{recs.length === 1 ? "" : "es"} {view.kind === "junction" ? "at this junction" : "at this spot"} between 2020 and 2024. That is a fact about the past, not a prediction. The data does not include traffic volumes, crashes without injury, or causes, so a busy junction can show more crashes simply because more people use it.{view.kind === "junction" ? " Crashes at junctions are placed on the junction point, not their exact spot." : ""}</p>
        <p>Source: Central Bureau of Statistics, police-reported injury crashes.</p></details>
      <div style={{ display: "flex", gap: 8 }}>
        <a className="btn wide" href={googleMapsUrl(null, { name, lat: view.lat, lon: view.lon }, "car")} target="_blank" rel="noreferrer"><Icon.external size={16} /> Directions in Google Maps</a>
      </div>
    </div>
  );
}

function PlaceSearch({ onPick, placeholder = "Search a place in Tel Aviv-Yafo", value }: { onPick: (p: Place) => void; placeholder?: string; value?: string }) {
  const [q, setQ] = useState(value ?? ""); const [res, setRes] = useState<Place[] | null>(null); const [state, setState] = useState<"idle" | "busy" | "error">("idle");
  useEffect(() => { if (value !== undefined) setQ(value); }, [value]);
  const go = async () => { if (q.trim().length < 2) return; setState("busy"); try { setRes(await searchPlaces(q.trim())); setState("idle"); } catch { setState("error"); setRes([]); } };
  return (
    <form className="search nav-search" role="search" onSubmit={(e) => { e.preventDefault(); go(); }}>
      <Icon.search size={16} />
      <input aria-label={placeholder} placeholder={placeholder} value={q} onChange={(e) => { setQ(e.target.value); setRes(null); }} />
      <button className="btn" type="submit" disabled={state === "busy"}>{state === "busy" ? "…" : "Search"}</button>
      {res && (
        <div className="results" role="listbox">
          {state === "error" && <div className="hint">Search is unavailable right now. Try again.</div>}
          {state !== "error" && !res.length && <div className="hint">No places found in the Tel Aviv-Yafo area.</div>}
          {res.map((p) => <button type="button" role="option" key={p.lat + "," + p.lon} onClick={() => { setQ(p.name); setRes(null); onPick(p); }}>{p.name}</button>)}
          <div className="hint">Search by OpenStreetMap Nominatim. Your search text is sent to that service.</div>
        </div>
      )}
    </form>
  );
}

function ReportFlow({ map }: { map: MLMap | null }) {
  const [reports, setReports] = useLocal<CommunityReport[]>(KEYS.reports, []);
  const [step, setStep] = useState<0 | 1 | 2 | 3 | 4>(0);
  const [stationary, setStationary] = useState(false);
  const [loc, setLoc] = useState<{ lat: number; lon: number; nearby: string } | null>(null);
  const [cat, setCat] = useState<HazardCategory | null>(null);
  const [desc, setDesc] = useState("");
  const [done, setDone] = useState<CommunityReport | null>(null);
  const pickCentre = () => { const c = visibleCentre(map); if (!c) return; setLoc({ lat: +c.lat.toFixed(6), lon: +c.lng.toFixed(6), nearby: c.google || !map ? "" : nearbyStreetNames(map, c).slice(0, 2).join(" & ") }); setStep(2); };
  if (done) return (
    <div className="sheet-body">
      <h2>Report sent for review</h2>
      <p>Reference <b>{done.id}</b> · status <span className="pill pending">Pending review</span></p>
      <p className="muted">In this prototype your report is stored in this browser and appears in the simulated municipal review queue (GeoPulse Intelligence → Community observations). It is not sent to a real municipality, and it is never mixed with official crash records.</p>
      <div style={{ display: "flex", gap: 8 }}><a className="btn wide" href="#/navigate/saved">See my reports</a><button className="btn wide" onClick={() => { setDone(null); setStep(0); setLoc(null); setCat(null); setDesc(""); }}>Report another</button></div>
    </div>
  );
  return (
    <div className="sheet-body">
      <ol className="steps" aria-label="Steps">{["Safety", "Location", "Hazard", "Details", "Review"].map((s, i) => <li key={s} aria-current={step === i ? "step" : undefined} className={i < step ? "done" : ""}>{s}</li>)}</ol>
      {step === 0 && <>
        <p>Only report when you are safely stopped. Never use your phone while driving or riding.</p>
        <label className="check" style={{ gridTemplateColumns: "16px 1fr" }}><input type="checkbox" checked={stationary} onChange={(e) => setStationary(e.target.checked)} /><span>I am not driving or riding right now</span></label>
        <button className="btn wide" disabled={!stationary} onClick={() => setStep(1)}>Continue</button>
      </>}
      {step === 1 && <>
        <p>Move the map so the cross sits on the hazard, then confirm. Your own location is not used or stored.</p>
        <MapCross map={map} />
        <button className="btn wide" onClick={pickCentre}><Icon.pin size={16} /> Use the point under the cross</button>
      </>}
      {step === 2 && <>
        <p>What kind of hazard?</p>
        <div className="hazards">{HAZARDS.map((h) => <button key={h} className="chip" aria-pressed={cat === h} onClick={() => setCat(h)}>{h}</button>)}</div>
        <div style={{ display: "flex", gap: 8 }}><button className="btn ghost" onClick={() => setStep(1)}>Back</button><button className="btn wide" disabled={!cat} onClick={() => setStep(3)}>Continue</button></div>
      </>}
      {step === 3 && <>
        <label style={{ display: "grid", gap: 6 }}><span>Describe it (optional)</span>
          <textarea className="select" maxLength={280} value={desc} onChange={(e) => setDesc(e.target.value)} placeholder="e.g. Deep pothole in the right lane" /></label>
        <span className="muted">{280 - desc.length} characters left. Please don't include names, phone numbers or car plates.</span>
        <div style={{ display: "flex", gap: 8 }}><button className="btn ghost" onClick={() => setStep(2)}>Back</button><button className="btn wide" onClick={() => setStep(4)}>Review</button></div>
      </>}
      {step === 4 && loc && cat && <>
        <table className="dt"><tbody>
          <tr><td>Hazard</td><td>{cat}</td></tr><tr><td>Location</td><td>{loc.nearby || "Point chosen on map"} ({loc.lat.toFixed(5)}, {loc.lon.toFixed(5)})</td></tr>
          <tr><td>Description</td><td>{desc || "None"}</td></tr><tr><td>Personal data</td><td>None collected</td></tr>
        </tbody></table>
        <div style={{ display: "flex", gap: 8 }}><button className="btn ghost" onClick={() => setStep(3)}>Back</button>
          <button className="btn wide" onClick={() => { const r: CommunityReport = { id: uid(), lat: loc.lat, lon: loc.lon, category: cat, description: desc.trim(), nearby: loc.nearby, submitted: nowIso(), status: "Pending review", officerNotes: "", history: [{ at: nowIso(), text: "Submitted by a member of the public (GeoPulse Navigate)" }] }; setReports([r, ...reports]); setDone(r); }}>Submit report</button></div>
      </>}
    </div>
  );
}

function MyReportsScreen() {
  const [reports] = useLocal<CommunityReport[]>(KEYS.reports, []);
  return (
    <div className="sheet-body">
      {backendReady ? <MyReports /> : <>
      <div className="label">My hazard reports ({reports.length})</div>
      {!reports.length ? <p className="muted">Reports you submit appear here with their review status.</p> : <div className="list">{reports.map((r) => (
        <div key={r.id} className="list-row" style={{ cursor: "default" }}><span className="t">{r.category}</span><span className={`pill ${{ "Pending review": "pending", Verified: "verified", Rejected: "rejected", Resolved: "resolved" }[r.status]}`}>{r.status}</span>
          <span className="m">{r.nearby || "Point on map"} · {new Date(r.submitted).toLocaleDateString("en-GB")}</span><span className="m">{r.status === "Pending review" ? "Awaiting review" : "Reviewed"}</span></div>))}</div>}
        <p className="muted">Stored only on this device. Offline demo: reviews happen in the simulated municipal workspace.</p></>}
    </div>
  );
}

function About({ meta, total }: { meta: Meta; total: number }) {
  return (
    <div className="sheet-body about">
      <h2>What this map shows</h2>
      <p>Places in Tel&nbsp;Aviv‑Yafo where police recorded a road crash in which someone was injured, 2020–2024: {fmt(total)} crashes. The information comes from Israel's Central Bureau of Statistics.</p>
      <h2>What it does not show</h2>
      <p>It does not predict future crashes, rate how safe a street is, or show live traffic. Crashes without injury are not included. A place with nothing highlighted is not necessarily safe.</p>
      <h2>Why the past is not a prediction</h2>
      <p>Busy places record more crashes simply because more people pass through them, and small numbers can be chance. Use the map to be aware, not to judge risk.</p>
      <h2>Walking, cycling or driving</h2>
      <p>Choose how you travel in Journey to get a walking, cycling or driving route, then see where injury crashes were recorded along and around it. The map shows the same records for everyone; the only road-user detail in the data is whether a pedestrian was hit. Fewer recorded crashes along a route does not make it safer.</p>
      <h2>Citizen reports are different</h2>
      <p>Hazards you report are your observations. They go to a review queue and are never counted as official crash records.{backendReady && " Reports appear on the map with their review status (for example plausible, verified or active) and leave it once cleared or after 48 hours. They show only what GeoPulse users have sent, not every incident on the road."}</p>
      <MyMapsExport />
      <h2>Coming later (concept)</h2>
      <div className="concept"><span className="label">Concept · not built</span><p>Spoken, hands-free advisories when approaching a place with many recorded crashes, designed so drivers never need to look at or touch the screen. This needs validated thresholds and safety testing first. No live crash detection is planned or implied.</p></div>
      <p className="muted">Data {meta.dataVersion} · map © OpenStreetMap contributors (OpenFreeMap) · search by OpenStreetMap Nominatim · routing by {backendReady ? "openrouteservice (HeiGIT)" : "OpenStreetMap services"} · independent prototype, not affiliated with Google, Waze or any authority.</p>
    </div>
  );
}
