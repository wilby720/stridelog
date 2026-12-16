"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import "leaflet/dist/leaflet.css";
import { Compass, Flame, Layers, MapPin, Mountain } from "lucide-react";
import type { HeatmapRouteItem } from "@/lib/queries";
import { decodePolyline } from "@/lib/polyline";
import { ACTIVITY_COLORS, formatDuration, metersToMiles } from "@/lib/units";

type BaseStyle = "dark" | "streets" | "satellite";
type ColorMode = "heat" | "activity";

const BASE_LAYERS: Record<
  BaseStyle,
  { url: string; attribution: string; label: string }
> = {
  dark: {
    url: "https://tile.openstreetmap.org/{z}/{x}/{y}.png",
    attribution: "&copy; OpenStreetMap contributors",
    label: "Dark",
  },
  streets: {
    url: "https://tile.openstreetmap.org/{z}/{x}/{y}.png",
    attribution: "&copy; OpenStreetMap contributors",
    label: "Streets",
  },
  satellite: {
    url: "https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}",
    attribution: "Tiles &copy; Esri",
    label: "Satellite",
  },
};

interface RegionCluster {
  key: string;
  label: string;
  count: number;
  bounds: [[number, number], [number, number]];
}

function escapeHtml(s: string): string {
  return s
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

export function PersonalHeatmap({ routes }: { routes: HeatmapRouteItem[] }) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<import("leaflet").Map | null>(null);
  const tileRef = useRef<import("leaflet").TileLayer | null>(null);
  const tileUrlRef = useRef<string | null>(null);
  const canvasRendererRef = useRef<import("leaflet").Canvas | null>(null);
  const layerGroupRef = useRef<import("leaflet").LayerGroup | null>(null);
  const hasInitialFitRef = useRef(false);

  const [mapReady, setMapReady] = useState(false);
  const [activityFilter, setActivityFilter] = useState<string>("All");
  const [yearFilter, setYearFilter] = useState<string>("All");
  const [baseStyle, setBaseStyle] = useState<BaseStyle>("dark");
  const [colorMode, setColorMode] = useState<ColorMode>("heat");
  const [activeRegion, setActiveRegion] = useState<string>("primary");

  // Pre-decode all polylines once on mount (very fast: ~1,300 routes in ~15ms)
  const decoded = useMemo(
    () =>
      routes.map((r) => ({
        ...r,
        year: r.workoutDate.slice(0, 4),
        points: decodePolyline(r.polyline),
      })),
    [routes]
  );

  const availableActivities = useMemo(() => {
    const counts = new Map<string, number>();
    for (const r of decoded) {
      counts.set(r.activityType, (counts.get(r.activityType) ?? 0) + 1);
    }
    return ["All", ...Array.from(counts.entries()).sort((a, b) => b[1] - a[1]).map(([k]) => k)];
  }, [decoded]);

  const availableYears = useMemo(() => {
    const set = new Set<string>();
    for (const r of decoded) set.add(r.year);
    return Array.from(set).sort((a, b) => b.localeCompare(a));
  }, [decoded]);

  const filtered = useMemo(() => {
    return decoded.filter((r) => {
      if (activityFilter !== "All" && r.activityType !== activityFilter) return false;
      if (yearFilter !== "All" && r.year !== yearFilter) return false;
      return r.points.length >= 2;
    });
  }, [decoded, activityFilter, yearFilter]);

  // Auto-cluster routes into geographic regions (~0.6 deg cells) for 1-click travel jumps
  const regions = useMemo<RegionCluster[]>(() => {
    const buckets = new Map<
      string,
      {
        items: typeof filtered;
        minLat: number;
        maxLat: number;
        minLng: number;
        maxLng: number;
      }
    >();

    for (const r of filtered) {
      const gx = Math.round(r.startLat / 0.6);
      const gy = Math.round(r.startLng / 0.6);
      const key = `${gx}_${gy}`;
      const existing = buckets.get(key);
      if (existing) {
        existing.items.push(r);
        if (r.minLat < existing.minLat) existing.minLat = r.minLat;
        if (r.maxLat > existing.maxLat) existing.maxLat = r.maxLat;
        if (r.minLng < existing.minLng) existing.minLng = r.minLng;
        if (r.maxLng > existing.maxLng) existing.maxLng = r.maxLng;
      } else {
        buckets.set(key, {
          items: [r],
          minLat: r.minLat,
          maxLat: r.maxLat,
          minLng: r.minLng,
          maxLng: r.maxLng,
        });
      }
    }

    const sorted = Array.from(buckets.entries())
      .map(([key, b]) => {
        // Pick most common non-empty courseName in cluster as friendly label
        const nameCounts = new Map<string, number>();
        for (const it of b.items) {
          if (it.courseName) {
            nameCounts.set(it.courseName, (nameCounts.get(it.courseName) ?? 0) + 1);
          }
        }
        const topName = Array.from(nameCounts.entries()).sort((a, b2) => b2[1] - a[1])[0]?.[0];
        const centerLat = ((b.minLat + b.maxLat) / 2).toFixed(1);
        const centerLng = ((b.minLng + b.maxLng) / 2).toFixed(1);
        const label = topName
          ? topName.length > 22
            ? `${topName.slice(0, 21)}…`
            : topName
          : `${centerLat}°, ${centerLng}°`;
        return {
          key,
          label,
          count: b.items.length,
          bounds: [
            [b.minLat, b.minLng],
            [b.maxLat, b.maxLng],
          ] as [[number, number], [number, number]],
        };
      })
      .sort((a, b) => b.count - a.count);

    // Label the largest cluster as Primary Area (Home)
    if (sorted.length > 0) {
      sorted[0].label = `Home Area (${sorted[0].count})`;
    }
    return sorted.slice(0, 10);
  }, [filtered]);

  const stats = useMemo(() => {
    let miles = 0;
    let gainFt = 0;
    let minDate = "";
    let maxDate = "";
    for (const r of filtered) {
      miles += metersToMiles(r.distanceM);
      if (r.elevationGainFt) gainFt += r.elevationGainFt;
      if (!minDate || r.workoutDate < minDate) minDate = r.workoutDate;
      if (!maxDate || r.workoutDate > maxDate) maxDate = r.workoutDate;
    }
    return { count: filtered.length, miles, gainFt, minDate, maxDate };
  }, [filtered]);

  const heatStroke = baseStyle === "streets" ? "#059669" : "#f97316";

  // Initialize Leaflet map once with a single reusable Canvas renderer
  useEffect(() => {
    if (!containerRef.current) return;
    let cancelled = false;

    async function init() {
      const L = (await import("leaflet")).default;
      if (cancelled || !containerRef.current) return;

      const initialCenter: [number, number] =
        routes.length > 0 ? [routes[0].startLat, routes[0].startLng] : [39.8, -98.5];
      const initialZoom = routes.length > 0 ? 11 : 4;

      const map = L.map(containerRef.current, {
        center: initialCenter,
        zoom: initialZoom,
        preferCanvas: true,
      });

      const cfg = BASE_LAYERS[baseStyle];
      tileRef.current = L.tileLayer(cfg.url, {
        attribution: cfg.attribution,
        maxZoom: 19,
      }).addTo(map);
      tileUrlRef.current = cfg.url;

      canvasRendererRef.current = L.canvas({ padding: 0.5, tolerance: 6 });
      layerGroupRef.current = L.layerGroup().addTo(map);
      mapRef.current = map;
      setMapReady(true);
    }

    init();

    return () => {
      cancelled = true;
      setMapReady(false);
      if (mapRef.current) {
        mapRef.current.remove();
        mapRef.current = null;
        tileRef.current = null;
        tileUrlRef.current = null;
        canvasRendererRef.current = null;
        layerGroupRef.current = null;
      }
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Swap tile layer only when the underlying tile URL actually changes (dark & streets share OSM tiles)
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !mapReady) return;
    const cfg = BASE_LAYERS[baseStyle];
    if (tileUrlRef.current === cfg.url) return;

    let active = true;
    import("leaflet").then(({ default: L }) => {
      if (!active || !mapRef.current) return;
      if (tileRef.current) {
        map.removeLayer(tileRef.current);
      }
      tileRef.current = L.tileLayer(cfg.url, {
        attribution: cfg.attribution,
        maxZoom: 19,
      }).addTo(map);
      tileUrlRef.current = cfg.url;
    });
    return () => {
      active = false;
    };
  }, [baseStyle, mapReady]);

  // Redraw polylines onto the single shared Canvas renderer when routes or stroke style change
  useEffect(() => {
    if (!mapReady) return;
    let active = true;

    async function draw() {
      const L = (await import("leaflet")).default;
      if (
        !active ||
        !mapRef.current ||
        !layerGroupRef.current ||
        !canvasRendererRef.current
      ) {
        return;
      }

      const map = mapRef.current;
      const group = layerGroupRef.current;
      const canvasRenderer = canvasRendererRef.current;
      group.clearLayers();

      // Adjust opacity based on density so overlapping tracks glow warmly
      const baseOpacity =
        filtered.length > 400
          ? 0.24
          : filtered.length > 100
            ? 0.36
            : filtered.length > 20
              ? 0.55
              : 0.85;

      for (const r of filtered) {
        const stroke =
          colorMode === "activity"
            ? ACTIVITY_COLORS[r.activityType] ?? "#10b981"
            : heatStroke;

        const line = L.polyline(r.points, {
          renderer: canvasRenderer,
          color: stroke,
          weight: filtered.length > 300 ? 2.2 : 3,
          opacity: baseOpacity,
          lineCap: "round",
          lineJoin: "round",
        });

        const distLabel = r.distanceM
          ? `${metersToMiles(r.distanceM).toFixed(2)} mi`
          : "";
        const durLabel = formatDuration(r.durationSec);
        const elevLabel =
          r.elevationGainFt != null
            ? `+${Math.round(r.elevationGainFt).toLocaleString()} ft`
            : "";

        line.on("click", (ev) => {
          const popupHtml = `
            <div style="min-width:170px;font-family:system-ui,sans-serif;font-size:12px;line-height:1.4">
              <div style="font-weight:700;color:#0f172a;margin-bottom:2px">
                ${escapeHtml(r.courseName || r.activityType)}
              </div>
              <div style="color:#475569;margin-bottom:4px">
                ${escapeHtml(r.workoutDate)} · ${escapeHtml(r.activityType)}
              </div>
              <div style="color:#0f172a;font-weight:600;margin-bottom:6px">
                ${[distLabel, durLabel !== "—" ? durLabel : "", elevLabel].filter(Boolean).join(" · ")}
              </div>
              <a href="/workouts/${encodeURIComponent(r.workoutId)}"
                 style="display:inline-block;color:#059669;font-weight:600;text-decoration:none">
                View workout &rarr;
              </a>
            </div>
          `;
          L.popup().setLatLng(ev.latlng).setContent(popupHtml).openOn(map);
        });

        line.addTo(group);
      }

      // On first load, zoom nicely into the primary home cluster
      if (!hasInitialFitRef.current && regions.length > 0) {
        hasInitialFitRef.current = true;
        map.fitBounds(regions[0].bounds, { padding: [32, 32], maxZoom: 13 });
      }
    }

    draw();
    return () => {
      active = false;
    };
  }, [mapReady, filtered, colorMode, heatStroke, regions]);

  function jumpToBounds(
    regionKey: string,
    bounds: [[number, number], [number, number]]
  ) {
    setActiveRegion(regionKey);
    if (mapRef.current) {
      mapRef.current.fitBounds(bounds, { padding: [32, 32], maxZoom: 14 });
    }
  }

  function jumpToAll() {
    setActiveRegion("all");
    if (!mapRef.current || filtered.length === 0) return;
    let minLat = filtered[0].minLat;
    let maxLat = filtered[0].maxLat;
    let minLng = filtered[0].minLng;
    let maxLng = filtered[0].maxLng;
    for (const r of filtered) {
      if (r.minLat < minLat) minLat = r.minLat;
      if (r.maxLat > maxLat) maxLat = r.maxLat;
      if (r.minLng < minLng) minLng = r.minLng;
      if (r.maxLng > maxLng) maxLng = r.maxLng;
    }
    mapRef.current.fitBounds(
      [
        [minLat, minLng],
        [maxLat, maxLng],
      ],
      { padding: [32, 32] }
    );
  }

  return (
    <div className="space-y-4">
      {/* Controls & KPI Bar */}
      <section className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm space-y-3">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
          {/* Activity Pills */}
          <div className="flex items-center gap-1.5 flex-wrap">
            {availableActivities.map((act) => (
              <button
                key={act}
                type="button"
                onClick={() => {
                  setActivityFilter(act);
                  setActiveRegion("primary");
                }}
                className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition cursor-pointer ${
                  activityFilter === act
                    ? "bg-slate-900 text-white"
                    : "bg-slate-100 text-slate-600 hover:bg-slate-200"
                }`}
              >
                {act}
              </button>
            ))}

            <select
              value={yearFilter}
              onChange={(e) => {
                setYearFilter(e.target.value);
                setActiveRegion("primary");
              }}
              className="ml-1 rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-xs font-semibold text-slate-700 tabular-nums focus:border-emerald-500 focus:outline-none"
            >
              <option value="All">All Years</option>
              {availableYears.map((y) => (
                <option key={y} value={y}>
                  {y}
                </option>
              ))}
            </select>
          </div>

          {/* Color & Basemap Switchers */}
          <div className="flex flex-wrap items-center gap-2">
            <div className="inline-flex rounded-lg bg-slate-100 p-0.5">
              <button
                type="button"
                onClick={() => setColorMode("heat")}
                className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-md text-xs font-semibold transition cursor-pointer ${
                  colorMode === "heat"
                    ? "bg-white text-slate-900 shadow-sm"
                    : "text-slate-600"
                }`}
              >
                <Flame className="h-3 w-3 text-orange-500" />
                Heat Glow
              </button>
              <button
                type="button"
                onClick={() => setColorMode("activity")}
                className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-md text-xs font-semibold transition cursor-pointer ${
                  colorMode === "activity"
                    ? "bg-white text-slate-900 shadow-sm"
                    : "text-slate-600"
                }`}
              >
                <Layers className="h-3 w-3 text-emerald-600" />
                By Activity
              </button>
            </div>

            <div className="inline-flex rounded-lg bg-slate-100 p-0.5">
              {(Object.keys(BASE_LAYERS) as BaseStyle[]).map((style) => (
                <button
                  key={style}
                  type="button"
                  onClick={() => setBaseStyle(style)}
                  className={`px-2.5 py-1 rounded-md text-xs font-semibold transition cursor-pointer ${
                    baseStyle === style
                      ? "bg-white text-slate-900 shadow-sm"
                      : "text-slate-600 hover:text-slate-900"
                  }`}
                >
                  {BASE_LAYERS[style].label}
                </button>
              ))}
            </div>
          </div>
        </div>

        {/* Region Quick-Jump Chips */}
        {regions.length > 0 && (
          <div className="flex items-center gap-1.5 flex-wrap pt-2 border-t border-slate-100">
            <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-slate-500 mr-1">
              <Compass className="h-3.5 w-3.5 text-emerald-600" />
              Locations:
            </span>
            <button
              type="button"
              onClick={jumpToAll}
              className={`rounded-md border px-2 py-0.5 text-[11px] font-semibold transition cursor-pointer ${
                activeRegion === "all"
                  ? "border-emerald-500 bg-emerald-50 text-emerald-800"
                  : "border-slate-200 bg-slate-50 text-slate-600 hover:bg-slate-100"
              }`}
            >
              All World ({filtered.length})
            </button>
            {regions.map((reg, idx) => {
              const rKey = idx === 0 ? "primary" : reg.key;
              return (
                <button
                  key={reg.key}
                  type="button"
                  onClick={() => jumpToBounds(rKey, reg.bounds)}
                  className={`rounded-md border px-2 py-0.5 text-[11px] font-medium transition cursor-pointer ${
                    activeRegion === rKey
                      ? "border-emerald-500 bg-emerald-50 text-emerald-800 font-semibold"
                      : "border-slate-200 bg-slate-50 text-slate-600 hover:bg-slate-100"
                  }`}
                >
                  {idx === 0 ? reg.label : `${reg.label} (${reg.count})`}
                </button>
              );
            })}
          </div>
        )}
      </section>

      {/* Live Map Stats Strip */}
      <div className="flex flex-wrap items-center justify-between gap-2 px-1 text-xs text-slate-600 tabular-nums">
        <div className="flex flex-wrap items-center gap-4">
          <span className="inline-flex items-center gap-1.5 font-semibold text-slate-900">
            <MapPin className="h-3.5 w-3.5 text-emerald-600" />
            {stats.count.toLocaleString()} GPS routes
          </span>
          <span>
            <span className="font-semibold text-slate-900">
              {Math.round(stats.miles).toLocaleString()}
            </span>{" "}
            tracked miles
          </span>
          {stats.gainFt > 0 && (
            <span className="inline-flex items-center gap-1">
              <Mountain className="h-3.5 w-3.5 text-slate-400" />
              <span className="font-semibold text-slate-900">
                {Math.round(stats.gainFt).toLocaleString()}
              </span>{" "}
              ft total climb
            </span>
          )}
          {stats.minDate && stats.maxDate && (
            <span className="text-slate-400">
              {stats.minDate} → {stats.maxDate}
            </span>
          )}
        </div>
        <span className="text-[11px] text-slate-400">
          Click any route on the map to inspect its workout
        </span>
      </div>

      {/* Full-Width Interactive Map Canvas */}
      <div className="rounded-2xl border border-slate-200 bg-slate-950 shadow-sm overflow-hidden">
        <div
          ref={containerRef}
          className={`h-[68vh] min-h-[500px] w-full z-0 ${baseStyle === "dark" ? "stridelog-dark-tiles" : ""}`}
        />
      </div>
    </div>
  );
}
