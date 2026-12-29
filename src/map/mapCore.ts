// Shared MapLibre setup for both experiences: one basemap, one crash source, consistent layers.
import maplibregl, { type Map as MLMap, type GeoJSONSource } from "maplibre-gl";
import { distanceToLine } from "../data/aggregate";

/** OpenFreeMap "dark" style: OpenStreetMap data, free, no API key (attribution shown by the map). */
export const BASEMAP = "https://tiles.openfreemap.org/styles/dark";
export const TA_BOUNDS: [[number, number], [number, number]] = [[34.739, 32.028], [34.848, 32.147]];
export const SEV_HEX = { 1: "#cce3fd", 2: "#6aabf1", 3: "#2370cd" } as const;
const FONT = ["Noto Sans Bold"];

/** Panel-aware padding that never exceeds the map size (MapLibre refuses to fit otherwise). */
export function fitPadding(el: HTMLElement, want: { top: number; left: number; right: number; bottom: number }) {
  const w = el.clientWidth, h = el.clientHeight, sx = Math.min(1, (w * 0.6) / Math.max(1, want.left + want.right)), sy = Math.min(1, (h * 0.5) / Math.max(1, want.top + want.bottom));
  return { top: want.top * sy, bottom: want.bottom * sy, left: want.left * sx, right: want.right * sx };
}

/** Maps need WebGL; without it (disabled, old device, some VMs) screens show a message instead of failing. */
export function webglAvailable() {
  try { const c = document.createElement("canvas"); return !!(c.getContext("webgl2") || c.getContext("webgl")); } catch { return false; }
}
export const NO_MAP_MESSAGE = "This browser cannot draw maps because WebGL is unavailable or turned off. Lists, journeys, reports and the review queue still work.";

export function createMap(el: HTMLElement, opts: { padding?: { top: number; left: number; right: number; bottom: number }; onBasemapError?: () => void } = {}) {
  const map = new maplibregl.Map({ container: el, style: BASEMAP, bounds: TA_BOUNDS, fitBoundsOptions: { padding: fitPadding(el, opts.padding ?? { top: 40, left: 40, right: 40, bottom: 40 }) }, attributionControl: { compact: true }, maxZoom: 18, minZoom: 10, dragRotate: false, pitchWithRotate: false });
  map.touchZoomRotate.disableRotation();
  let errored = false;
  map.on("error", (e) => {
    console.warn("[map]", e.error?.message ?? e);
    if (!errored && /tile|style|fetch|network/i.test(String(e.error?.message ?? ""))) { errored = true; opts.onBasemapError?.(); }
  });
  if (import.meta.env.DEV) (window as unknown as { __gpMap: MLMap }).__gpMap = map; // debugging handle in dev only
  map.on("style.load", () => tuneBasemap(map));
  return map;
}

/** MapLibre aborts in-flight style requests on remove(); removing after the style settles avoids an unhandled AbortError. */
export function safeRemove(map: MLMap) {
  if (map.isStyleLoaded()) map.remove();
  else { map.once("load", () => map.remove()); map.once("error", () => { try { map.remove(); } catch { /* already removed */ } }); }
}

/** Quiet the basemap further so data reads first: darker background, muted roads, smaller labels. */
function tuneBasemap(map: MLMap) {
  for (const l of map.getStyle()?.layers ?? []) {
    try {
      if (l.type === "background") map.setPaintProperty(l.id, "background-color", "#0b0c0a");
      if (l.type === "fill" && /water/.test(l.id)) map.setPaintProperty(l.id, "fill-color", "#0d1215");
      if (l.type === "line" && /road|highway|transportation/.test(l.id)) map.setPaintProperty(l.id, "line-opacity", 0.55);
      if (l.type === "symbol") map.setPaintProperty(l.id, "text-color", "#8d8b80");
    } catch { /* some layers lack the property; ignore */ }
  }
}

export function setBasemapLabels(map: MLMap, on: boolean) {
  if (!map.getStyle()) return;
  for (const l of map.getStyle().layers ?? []) if (l.type === "symbol" && !l.id.startsWith("gp-")) map.setLayoutProperty(l.id, "visibility", on ? "visible" : "none");
}

/** Adds the GeoPulse crash layers. `features` from aggregate.toFeatures (exact points + one feature per junction). */
export function addCrashLayers(map: MLMap, data: GeoJSON.FeatureCollection, mode: "intel" | "public") {
  map.addSource("gp-crashes", { type: "geojson", data, cluster: true, clusterRadius: 46, clusterMaxZoom: 14,
    clusterProperties: { total: ["+", ["get", "count"]], serious: ["+", ["+", ["get", "fatal"], ["get", "severe"]]] } });
  map.addSource("gp-density", { type: "geojson", data });
  map.addSource("gp-selected", { type: "geojson", data: { type: "FeatureCollection", features: [] } });

  // density: kernel density of recorded crashes (visual only; not a statistical hotspot test)
  map.addLayer({ id: "gp-density", type: "heatmap", source: "gp-density", layout: { visibility: mode === "public" ? "visible" : "none" },
    paint: { "heatmap-weight": ["interpolate", ["linear"], ["get", "count"], 1, 0.35, 20, 1], "heatmap-intensity": ["interpolate", ["linear"], ["zoom"], 11, 0.28, 13, 0.55, 15, 1.2],
      "heatmap-radius": ["interpolate", ["linear"], ["zoom"], 11, 6, 13, 12, 15, 24], "heatmap-opacity": ["interpolate", ["linear"], ["zoom"], 13, 0.85, 16, 0.25],
      "heatmap-color": ["interpolate", ["linear"], ["heatmap-density"], 0, "rgba(0,0,0,0)", 0.15, "rgba(35,112,205,0.35)", 0.4, "rgba(106,171,241,0.6)", 0.7, "rgba(194,129,47,0.75)", 1, "rgba(236,214,170,0.9)"] } });

  map.addLayer({ id: "gp-clusters", type: "circle", source: "gp-crashes", filter: ["has", "point_count"],
    paint: { "circle-color": "#2a2e25", "circle-stroke-color": "#5b604f", "circle-stroke-width": 1, "circle-opacity": 0.92,
      "circle-radius": ["step", ["get", "total"], 13, 25, 17, 100, 22, 300, 28] } });
  map.addLayer({ id: "gp-cluster-count", type: "symbol", source: "gp-crashes", filter: ["has", "point_count"],
    layout: { "text-field": ["to-string", ["get", "total"]], "text-font": FONT, "text-size": 11.5, "text-allow-overlap": true }, paint: { "text-color": "#d0cec5" } });
  // junctions: ring = "placed at junction by CBS"; ring colour/width = worst recorded severity; size = count
  map.addLayer({ id: "gp-junctions", type: "circle", source: "gp-crashes", filter: ["all", ["!", ["has", "point_count"]], ["==", ["get", "kind"], "junction"]],
    paint: { "circle-color": "rgba(11,12,10,0.55)", "circle-radius": ["interpolate", ["linear"], ["sqrt", ["get", "count"]], 1, 6, 6, 16],
      "circle-stroke-color": ["match", ["get", "sev"], 1, SEV_HEX[1], 2, SEV_HEX[2], SEV_HEX[3]],
      "circle-stroke-width": ["case", ["boolean", ["feature-state", "hover"], false], 3.2, ["match", ["get", "sev"], 1, 2.6, 2, 2, 1.4]] } });
  map.addLayer({ id: "gp-junction-count", type: "symbol", source: "gp-crashes", minzoom: 15, filter: ["all", ["!", ["has", "point_count"]], ["==", ["get", "kind"], "junction"], [">", ["get", "count"], 1]],
    layout: { "text-field": ["to-string", ["get", "count"]], "text-font": FONT, "text-size": 10.5, "text-allow-overlap": true }, paint: { "text-color": "#d0cec5" } });
  // exact non-junction crashes: filled dot; size and colour = severity
  map.addLayer({ id: "gp-points", type: "circle", source: "gp-crashes", filter: ["all", ["!", ["has", "point_count"]], ["==", ["get", "kind"], "crash"]],
    layout: { "circle-sort-key": ["-", 4, ["get", "sev"]] },
    paint: { "circle-color": ["match", ["get", "sev"], 1, SEV_HEX[1], 2, SEV_HEX[2], SEV_HEX[3]], "circle-radius": ["match", ["get", "sev"], 1, 6.5, 2, 4.8, 3.4],
      "circle-stroke-color": ["case", ["boolean", ["feature-state", "hover"], false], "#c2812f", "#0b0c0a"], "circle-stroke-width": ["case", ["boolean", ["feature-state", "hover"], false], 2, 1] } });
  map.addLayer({ id: "gp-selected", type: "circle", source: "gp-selected", paint: { "circle-radius": 18, "circle-color": "rgba(194,129,47,0.12)", "circle-stroke-color": "#c2812f", "circle-stroke-width": 2 } });
}

export function setCrashData(map: MLMap, data: GeoJSON.FeatureCollection) {
  (map.getSource("gp-crashes") as GeoJSONSource | undefined)?.setData(data);
  (map.getSource("gp-density") as GeoJSONSource | undefined)?.setData(data);
}
export function setSelected(map: MLMap, p: { lat: number; lon: number } | null) {
  (map.getSource("gp-selected") as GeoJSONSource | undefined)?.setData({ type: "FeatureCollection", features: p ? [{ type: "Feature", properties: {}, geometry: { type: "Point", coordinates: [p.lon, p.lat] } }] : [] });
}
export const visible = (map: MLMap, ids: string[], on: boolean) => ids.forEach((id) => map.getLayer(id) && map.setLayoutProperty(id, "visibility", on ? "visible" : "none"));

/** Nearest named streets (OpenStreetMap basemap) within `metres` of a point, nearest first. For orientation only:
 *  CBS records carry street codes, not names, so these are never presented as the record's own location name. */
export function nearbyStreetNames(map: MLMap, lngLat: { lng: number; lat: number }, metres = 60): string[] {
  const best = new Map<string, number>();
  for (const f of map.querySourceFeatures("openmaptiles", { sourceLayer: "transportation_name" })) {
    const n = (f.properties?.["name:en"] || f.properties?.["name_en"] || f.properties?.name) as string | undefined;
    if (!n) continue;
    const g = f.geometry; const lines: number[][][] = g.type === "LineString" ? [g.coordinates] : g.type === "MultiLineString" ? g.coordinates : [];
    for (const line of lines) {
      const d = distanceToLine(lngLat.lat, lngLat.lng, line as [number, number][]);
      if (d <= metres && d < (best.get(n) ?? Infinity)) best.set(n, d);
    }
  }
  return [...best.entries()].sort((a, b) => a[1] - b[1]).map(([n]) => n).slice(0, 3);
}

/** Index of street names currently loaded in basemap tiles, for local search without an external geocoder. */
export function streetIndex(map: MLMap) {
  const idx = new Map<string, [number, number, number, number]>();
  for (const f of map.querySourceFeatures("openmaptiles", { sourceLayer: "transportation_name" })) {
    const names = [f.properties?.["name:en"], f.properties?.["name_en"], f.properties?.name].filter(Boolean) as string[];
    const g = f.geometry; const coords: number[][] = g.type === "LineString" ? g.coordinates : g.type === "MultiLineString" ? g.coordinates.flat() : g.type === "Point" ? [g.coordinates] : [];
    if (!coords.length) continue;
    for (const n of new Set(names)) {
      const b = idx.get(n) ?? [Infinity, Infinity, -Infinity, -Infinity];
      for (const [x, y] of coords) { b[0] = Math.min(b[0], x); b[1] = Math.min(b[1], y); b[2] = Math.max(b[2], x); b[3] = Math.max(b[3], y); }
      idx.set(n, b);
    }
  }
  return idx;
}
