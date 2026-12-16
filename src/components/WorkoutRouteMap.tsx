"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import "leaflet/dist/leaflet.css";
import { MapPin, Mountain } from "lucide-react";
import {
  Area,
  AreaChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import type { ElevationSample } from "@/db/schema";
import { decodePolyline } from "@/lib/polyline";
import { ACTIVITY_COLORS } from "@/lib/units";

type TileStyle = "streets" | "light" | "satellite";

const TILE_LAYERS: Record<
  TileStyle,
  { url: string; attribution: string; label: string }
> = {
  streets: {
    url: "https://tile.openstreetmap.org/{z}/{x}/{y}.png",
    attribution: "&copy; OpenStreetMap contributors",
    label: "Streets",
  },
  light: {
    url: "https://tile.openstreetmap.org/{z}/{x}/{y}.png",
    attribution: "&copy; OpenStreetMap contributors",
    label: "Minimal",
  },
  satellite: {
    url: "https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}",
    attribution: "Tiles &copy; Esri",
    label: "Satellite",
  },
};

export function WorkoutRouteMap({
  polyline,
  elevations,
  elevationGainFt,
  activityType,
}: {
  polyline: string;
  elevations: ElevationSample[] | null;
  elevationGainFt: number | null;
  activityType: string;
}) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<import("leaflet").Map | null>(null);
  const tileRef = useRef<import("leaflet").TileLayer | null>(null);
  const tileUrlRef = useRef<string | null>(null);
  const [tileStyle, setTileStyle] = useState<TileStyle>("streets");

  const points = useMemo(() => decodePolyline(polyline), [polyline]);
  const strokeColor = ACTIVITY_COLORS[activityType] ?? "#10b981";

  useEffect(() => {
    if (!containerRef.current || points.length < 2) return;
    let cancelled = false;

    async function init() {
      const L = (await import("leaflet")).default;
      if (cancelled || !containerRef.current) return;

      if (mapRef.current) {
        mapRef.current.remove();
        mapRef.current = null;
      }

      const map = L.map(containerRef.current, {
        zoomControl: true,
        scrollWheelZoom: false,
      });

      const cfg = TILE_LAYERS[tileStyle];
      tileRef.current = L.tileLayer(cfg.url, {
        attribution: cfg.attribution,
        maxZoom: 19,
      }).addTo(map);
      tileUrlRef.current = cfg.url;

      // Subtle white halo behind route line for crisp legibility on all basemaps
      L.polyline(points, {
        color: "#ffffff",
        weight: 6.5,
        opacity: 0.85,
        lineJoin: "round",
        lineCap: "round",
      }).addTo(map);

      const routeLine = L.polyline(points, {
        color: strokeColor,
        weight: 3.75,
        opacity: 0.95,
        lineJoin: "round",
        lineCap: "round",
      }).addTo(map);

      // Start & Finish markers
      const startPt = points[0];
      const endPt = points[points.length - 1];
      L.circleMarker(startPt, {
        radius: 6,
        color: "#ffffff",
        weight: 2,
        fillColor: "#10b981",
        fillOpacity: 1,
      })
        .bindTooltip("Start", { direction: "top" })
        .addTo(map);

      L.circleMarker(endPt, {
        radius: 6,
        color: "#ffffff",
        weight: 2,
        fillColor: "#0f172a",
        fillOpacity: 1,
      })
        .bindTooltip("Finish", { direction: "top" })
        .addTo(map);

      map.fitBounds(routeLine.getBounds(), { padding: [28, 28] });
      mapRef.current = map;
    }

    init();

    return () => {
      cancelled = true;
      if (mapRef.current) {
        mapRef.current.remove();
        mapRef.current = null;
        tileRef.current = null;
        tileUrlRef.current = null;
      }
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [points, strokeColor]);

  // Swap tile layer only when the underlying tile URL actually changes (streets & light share OSM)
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    const cfg = TILE_LAYERS[tileStyle];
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
  }, [tileStyle]);

  const elevStats = useMemo(() => {
    if (!elevations || elevations.length < 2) return null;
    let minE = elevations[0].e;
    let maxE = elevations[0].e;
    for (const pt of elevations) {
      if (pt.e < minE) minE = pt.e;
      if (pt.e > maxE) maxE = pt.e;
    }
    return { minE, maxE };
  }, [elevations]);

  if (points.length < 2) return null;

  return (
    <section className="rounded-2xl border border-slate-200 bg-white shadow-sm overflow-hidden">
      <div className="px-5 py-3.5 border-b border-slate-100 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <MapPin className="h-4 w-4 text-emerald-600" />
          <h2 className="text-base font-semibold text-slate-900">GPS Route</h2>
          {elevationGainFt != null && (
            <span className="inline-flex items-center gap-1 rounded-md bg-slate-100 px-2 py-0.5 text-xs font-semibold tabular-nums text-slate-700">
              <Mountain className="h-3 w-3 text-slate-500" />+
              {Math.round(elevationGainFt).toLocaleString()} ft
            </span>
          )}
        </div>

        <div className="inline-flex rounded-lg bg-slate-100 p-0.5">
          {(Object.keys(TILE_LAYERS) as TileStyle[]).map((style) => (
            <button
              key={style}
              type="button"
              onClick={() => setTileStyle(style)}
              className={`px-2.5 py-1 rounded-md text-xs font-semibold transition cursor-pointer ${
                tileStyle === style
                  ? "bg-white text-slate-900 shadow-sm"
                  : "text-slate-600 hover:text-slate-900"
              }`}
            >
              {TILE_LAYERS[style].label}
            </button>
          ))}
        </div>
      </div>

      {/* Interactive Leaflet Map */}
      <div
        ref={containerRef}
        className={`h-80 sm:h-96 w-full z-0 ${tileStyle === "light" ? "stridelog-muted-tiles" : ""}`}
      />

      {/* Elevation Profile */}
      {elevations && elevations.length >= 2 && elevStats && (
        <div className="p-4 pt-3 border-t border-slate-100 bg-slate-50/40">
          <div className="flex items-center justify-between text-xs text-slate-500 mb-2">
            <span className="font-semibold text-slate-700">Elevation Profile</span>
            <span className="tabular-nums">
              Low {elevStats.minE.toLocaleString()} ft · High{" "}
              {elevStats.maxE.toLocaleString()} ft
              {elevationGainFt != null
                ? ` · Gain +${Math.round(elevationGainFt).toLocaleString()} ft`
                : ""}
            </span>
          </div>
          <div className="h-36 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart
                data={elevations}
                margin={{ top: 4, right: 8, left: -12, bottom: 0 }}
              >
                <defs>
                  <linearGradient id="elevFill" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor={strokeColor} stopOpacity={0.28} />
                    <stop offset="95%" stopColor={strokeColor} stopOpacity={0.03} />
                  </linearGradient>
                </defs>
                <CartesianGrid
                  strokeDasharray="3 3"
                  stroke="#e2e8f0"
                  vertical={false}
                />
                <XAxis
                  dataKey="d"
                  tick={{ fontSize: 10, fill: "#64748b" }}
                  axisLine={false}
                  tickLine={false}
                  tickFormatter={(v: number) => `${v} mi`}
                  minTickGap={24}
                />
                <YAxis
                  domain={[
                    Math.floor((elevStats.minE - 15) / 10) * 10,
                    Math.ceil((elevStats.maxE + 15) / 10) * 10,
                  ]}
                  tick={{ fontSize: 10, fill: "#64748b" }}
                  axisLine={false}
                  tickLine={false}
                  tickFormatter={(v: number) => `${v} ft`}
                />
                <Tooltip
                  content={({ active, payload }) => {
                    if (!active || !payload?.length) return null;
                    const pt = payload[0]?.payload as ElevationSample | undefined;
                    if (!pt) return null;
                    return (
                      <div className="rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 shadow-md text-xs tabular-nums">
                        <div className="font-semibold text-slate-900">
                          Mile {pt.d.toFixed(2)}
                        </div>
                        <div className="text-emerald-700 font-medium">
                          {pt.e.toLocaleString()} ft
                        </div>
                      </div>
                    );
                  }}
                />
                <Area
                  type="monotone"
                  dataKey="e"
                  stroke={strokeColor}
                  strokeWidth={2}
                  fill="url(#elevFill)"
                />
              </AreaChart>
            </ResponsiveContainer>
          </div>
        </div>
      )}
    </section>
  );
}
