"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { MapPin, Navigation, ShieldAlert, WifiOff } from "lucide-react";
import type { EvaluatedHospital, RoutingResult } from "@/lib/types";

interface RoutingMapProps {
  routing: RoutingResult;
  selectedHospitalId: string | null;
  onSelectHospital: (hospital: EvaluatedHospital) => void;
}

export function RoutingMap({
  routing,
  selectedHospitalId,
  onSelectHospital,
}: RoutingMapProps) {
  const mapContainerRef = useRef<HTMLDivElement | null>(null);
  const leafletMapRef = useRef<import("leaflet").Map | null>(null);
  const [useSvgFallback, setUseSvgFallback] = useState(false);
  const [tileErrors, setTileErrors] = useState(0);

  const selectedHospital = useMemo(
    () =>
      routing.allEvaluated.find((h) => h.hospital.id === selectedHospitalId) ??
      routing.recommended,
    [routing, selectedHospitalId]
  );

  // Listen for browser offline transitions cleanly
  useEffect(() => {
    const handleOffline = () => setUseSvgFallback(true);
    window.addEventListener("offline", handleOffline);
    return () => window.removeEventListener("offline", handleOffline);
  }, []);

  // Initialize & update Leaflet map when online/tile mode is active
  useEffect(() => {
    if (typeof window === "undefined") return;
    if (useSvgFallback || !mapContainerRef.current) return;

    let cancelled = false;

    async function renderLeaflet() {
      const L = (await import("leaflet")).default;
      if (cancelled || !mapContainerRef.current) return;

      if (!leafletMapRef.current) {
        const map = L.map(mapContainerRef.current, {
          zoomControl: true,
          attributionControl: false,
        }).setView(
          [routing.bystanderLocation.lat, routing.bystanderLocation.lng],
          12
        );

        const tiles = L.tileLayer(
          "https://tile.openstreetmap.org/{z}/{x}/{y}.png",
          {
            maxZoom: 18,
          }
        );

        tiles.on("tileerror", () => {
          setTileErrors((prev) => {
            const next = prev + 1;
            if (next >= 3) setUseSvgFallback(true);
            return next;
          });
        });

        tiles.addTo(map);
        leafletMapRef.current = map;
      }

      const map = leafletMapRef.current;

      // Clear existing non-tile layers
      map.eachLayer((layer) => {
        if (!(layer instanceof L.TileLayer)) {
          map.removeLayer(layer);
        }
      });

      const boundsPoints: [number, number][] = [
        [routing.bystanderLocation.lat, routing.bystanderLocation.lng],
      ];

      // Bystander marker
      const bystanderIcon = L.divIcon({
        className: "",
        html: `<div style="width:18px;height:18px;border-radius:9999px;background:#38bdf8;border:3px solid #ffffff;box-shadow:0 0 14px #38bdf8;"></div>`,
        iconSize: [18, 18],
        iconAnchor: [9, 9],
      });

      L.marker([routing.bystanderLocation.lat, routing.bystanderLocation.lng], {
        icon: bystanderIcon,
      })
        .addTo(map)
        .bindPopup(
          `<strong>Incident Location</strong><br/>${routing.bystanderLocation.label}`
        );

      // Hospital markers
      routing.allEvaluated.forEach((ev) => {
        const isSelected = selectedHospital?.hospital.id === ev.hospital.id;
        const isRecommended = ev.status === "RECOMMENDED";
        const isBypassed = ev.status === "BYPASSED";

        const color = isSelected
          ? "#10b981"
          : isRecommended
            ? "#34d399"
            : isBypassed
              ? "#f59e0b"
              : "#94a3b8";

        const markerHtml = isBypassed
          ? `<div style="padding:2px 6px;border-radius:9999px;background:#1e293b;border:1.5px solid #f59e0b;color:#fcd34d;font-size:10px;font-weight:700;white-space:nowrap;">✕ ${ev.etaMinutes}m</div>`
          : `<div style="padding:3px 8px;border-radius:9999px;background:${
              isSelected ? "#059669" : "#0f172a"
            };border:2px solid ${color};color:#ffffff;font-size:10px;font-weight:700;white-space:nowrap;box-shadow:0 0 12px rgba(16,185,129,0.45);">★ ${ev.etaMinutes}m</div>`;

        const icon = L.divIcon({
          className: "",
          html: markerHtml,
          iconSize: [52, 22],
          iconAnchor: [26, 11],
        });

        const marker = L.marker([ev.hospital.lat, ev.hospital.lng], { icon })
          .addTo(map)
          .on("click", () => {
            if (!isBypassed) onSelectHospital(ev);
          });

        const reasonHtml = isBypassed
          ? `<div style="color:#fbbf24;margin-top:4px;">BYPASSED: ${ev.bypassReasons.join("; ")}</div>`
          : `<div style="color:#34d399;margin-top:4px;">MATCHED • ${ev.hospital.icuBedsAvailable} ICU beds</div>`;

        marker.bindPopup(
          `<strong>${ev.hospital.shortName}</strong><br/>ETA: ${ev.etaMinutes} min (${ev.distanceKm} km)${reasonHtml}`
        );

        if (isSelected || isRecommended || routing.bypassedCloser.some((b) => b.hospital.id === ev.hospital.id)) {
          boundsPoints.push([ev.hospital.lat, ev.hospital.lng]);
        }
      });

      // Route polyline to selected/recommended capable hospital
      if (selectedHospital && selectedHospital.status !== "BYPASSED") {
        L.polyline(
          [
            [routing.bystanderLocation.lat, routing.bystanderLocation.lng],
            [selectedHospital.hospital.lat, selectedHospital.hospital.lng],
          ],
          {
            color: "#10b981",
            weight: 4,
            dashArray: "8, 8",
            opacity: 0.9,
          }
        ).addTo(map);
      }

      if (boundsPoints.length > 1) {
        map.fitBounds(boundsPoints, { padding: [32, 32], maxZoom: 13 });
      }
    }

    void renderLeaflet();

    return () => {
      cancelled = true;
    };
  }, [routing, selectedHospital, useSvgFallback, onSelectHospital]);

  // Cleanup map instance on unmount or fallback toggle
  useEffect(() => {
    if (useSvgFallback && leafletMapRef.current) {
      leafletMapRef.current.remove();
      leafletMapRef.current = null;
    }
  }, [useSvgFallback]);

  useEffect(() => {
    return () => {
      if (leafletMapRef.current) {
        leafletMapRef.current.remove();
        leafletMapRef.current = null;
      }
    };
  }, []);

  // Normalized coordinates for SVG tactical radar fallback
  const svgPoints = useMemo(() => {
    const allCoords = [
      { lat: routing.bystanderLocation.lat, lng: routing.bystanderLocation.lng },
      ...routing.allEvaluated.map((e) => ({
        lat: e.hospital.lat,
        lng: e.hospital.lng,
      })),
    ];

    const lats = allCoords.map((c) => c.lat);
    const lngs = allCoords.map((c) => c.lng);
    const minLat = Math.min(...lats) - 0.008;
    const maxLat = Math.max(...lats) + 0.008;
    const minLng = Math.min(...lngs) - 0.008;
    const maxLng = Math.max(...lngs) + 0.008;

    const project = (lat: number, lng: number) => {
      const x = ((lng - minLng) / Math.max(0.001, maxLng - minLng)) * 520 + 40;
      const y = (1 - (lat - minLat) / Math.max(0.001, maxLat - minLat)) * 200 + 30;
      return { x, y };
    };

    return {
      bystander: project(
        routing.bystanderLocation.lat,
        routing.bystanderLocation.lng
      ),
      hospitals: routing.allEvaluated.map((ev) => ({
        ev,
        pos: project(ev.hospital.lat, ev.hospital.lng),
      })),
    };
  }, [routing]);

  return (
    <div className="rounded-xl border border-slate-800 bg-slate-950/90 overflow-hidden">
      <div className="flex items-center justify-between border-b border-slate-800 px-3 py-2 text-xs">
        <div className="flex items-center gap-2 text-slate-300">
          <Navigation className="h-3.5 w-3.5 text-emerald-400" />
          <span className="font-semibold">Capability Route Map</span>
          <span className="text-slate-500 hidden sm:inline">
            • {routing.bystanderLocation.label}
          </span>
        </div>
        <button
          type="button"
          onClick={() => setUseSvgFallback((v) => !v)}
          className="rounded-md border border-slate-700 bg-slate-900 px-2 py-1 text-[11px] font-medium text-slate-300 hover:bg-slate-800"
        >
          {useSvgFallback ? "Try Street Tiles" : "Offline Tactical Map"}
        </button>
      </div>

      {useSvgFallback ? (
        <div className="relative h-64 w-full bg-[#09101d]">
          {tileErrors >= 3 && (
            <div className="absolute right-2 top-2 z-10 inline-flex items-center gap-1 rounded-full bg-slate-900/90 border border-slate-700 px-2 py-0.5 text-[10px] text-amber-300">
              <WifiOff className="h-3 w-3" />
              <span>Offline Tactical Radar</span>
            </div>
          )}
          <svg
            viewBox="0 0 600 260"
            className="h-full w-full"
            role="img"
            aria-label="Capability-aware hospital routing map"
          >
            {/* Subtle radar grid */}
            <defs>
              <pattern
                id="gh-grid"
                width="30"
                height="30"
                patternUnits="userSpaceOnUse"
              >
                <path
                  d="M 30 0 L 0 0 0 30"
                  fill="none"
                  stroke="rgba(148,163,184,0.08)"
                  strokeWidth="1"
                />
              </pattern>
            </defs>
            <rect width="600" height="260" fill="url(#gh-grid)" />

            {/* Route line to selected hospital */}
            {selectedHospital &&
              (() => {
                const target = svgPoints.hospitals.find(
                  (h) => h.ev.hospital.id === selectedHospital.hospital.id
                );
                if (!target) return null;
                return (
                  <line
                    x1={svgPoints.bystander.x}
                    y1={svgPoints.bystander.y}
                    x2={target.pos.x}
                    y2={target.pos.y}
                    stroke="#10b981"
                    strokeWidth="3"
                    strokeDasharray="7 5"
                  />
                );
              })()}

            {/* Bypassed dashed warning lines */}
            {routing.bypassedCloser.map((b) => {
              const target = svgPoints.hospitals.find(
                (h) => h.ev.hospital.id === b.hospital.id
              );
              if (!target) return null;
              return (
                <line
                  key={`bypass-line-${b.hospital.id}`}
                  x1={svgPoints.bystander.x}
                  y1={svgPoints.bystander.y}
                  x2={target.pos.x}
                  y2={target.pos.y}
                  stroke="rgba(245, 158, 11, 0.45)"
                  strokeWidth="1.5"
                  strokeDasharray="3 4"
                />
              );
            })}

            {/* Hospital Nodes */}
            {svgPoints.hospitals.map(({ ev, pos }) => {
              const isSelected = selectedHospital?.hospital.id === ev.hospital.id;
              const isBypassed = ev.status === "BYPASSED";
              return (
                <g
                  key={ev.hospital.id}
                  transform={`translate(${pos.x}, ${pos.y})`}
                  className={isBypassed ? "cursor-not-allowed" : "cursor-pointer"}
                  onClick={() => {
                    if (!isBypassed) onSelectHospital(ev);
                  }}
                >
                  <circle
                    r={isSelected ? 10 : 7}
                    fill={
                      isBypassed
                        ? "#1e293b"
                        : isSelected
                          ? "#10b981"
                          : "#0ea5e9"
                    }
                    stroke={isBypassed ? "#f59e0b" : "#ecfdf5"}
                    strokeWidth="2"
                  />
                  <text
                    y={-12}
                    textAnchor="middle"
                    fill={isBypassed ? "#fbbf24" : "#e2e8f0"}
                    fontSize="10"
                    fontWeight="600"
                  >
                    {ev.hospital.shortName} ({ev.etaMinutes}m)
                  </text>
                </g>
              );
            })}

            {/* Bystander Pin */}
            <g transform={`translate(${svgPoints.bystander.x}, ${svgPoints.bystander.y})`}>
              <circle r="14" fill="rgba(56, 189, 248, 0.2)" />
              <circle r="7" fill="#38bdf8" stroke="#ffffff" strokeWidth="2.5" />
              <text
                y={22}
                textAnchor="middle"
                fill="#7dd3fc"
                fontSize="10"
                fontWeight="700"
              >
                PATIENT
              </text>
            </g>
          </svg>
        </div>
      ) : (
        <div ref={mapContainerRef} className="h-64 w-full z-0" />
      )}

      {/* Legend */}
      <div className="flex flex-wrap items-center gap-4 border-t border-slate-800 bg-slate-900/70 px-3 py-2 text-[11px] text-slate-300">
        <span className="inline-flex items-center gap-1.5">
          <MapPin className="h-3.5 w-3.5 text-sky-400" />
          Patient Location
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="h-2.5 w-2.5 rounded-full bg-emerald-400" />
          Capable Matched Hospital
        </span>
        <span className="inline-flex items-center gap-1.5 text-amber-300">
          <ShieldAlert className="h-3.5 w-3.5 text-amber-400" />
          Bypassed (Missing Critical Capability)
        </span>
      </div>
    </div>
  );
}
