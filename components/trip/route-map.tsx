"use client";

import * as React from "react";
import L from "leaflet";
import "leaflet/dist/leaflet.css";
import { MapPin } from "lucide-react";
import { estimateLegTravel, getTravelModeMeta } from "@/lib/trip-ui-helpers";
import type { Stop } from "@/lib/types";

interface RouteMapProps {
  stops: Stop[];
  className?: string;
}

export function RouteMap({ stops, className = "h-80 w-full" }: RouteMapProps) {
  const containerRef = React.useRef<HTMLDivElement | null>(null);
  const mapRef = React.useRef<L.Map | null>(null);

  const mappableStops = React.useMemo(
    () =>
      stops.filter(
        (s): s is Stop & { lat: number; lng: number } =>
          typeof s.lat === "number" &&
          typeof s.lng === "number" &&
          Number.isFinite(s.lat) &&
          Number.isFinite(s.lng)
      ),
    [stops]
  );

  React.useEffect(() => {
    if (!containerRef.current || mappableStops.length === 0) return;

    if (mapRef.current) {
      mapRef.current.remove();
      mapRef.current = null;
    }

    const map = L.map(containerRef.current, {
      scrollWheelZoom: false,
      attributionControl: true,
    });
    mapRef.current = map;

    L.tileLayer("https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png", {
      attribution: "&copy; OpenStreetMap contributors",
      maxZoom: 18,
    }).addTo(map);

    const bounds = L.latLngBounds([]);

    // Draw polylines between consecutive mappable stops
    for (let i = 0; i < mappableStops.length - 1; i += 1) {
      const from = mappableStops[i]!;
      const to = mappableStops[i + 1]!;
      // Find mode on the original stops list (or from stop itself)
      const isFlight = from.mode_to_next === "flight";
      const est = estimateLegTravel(from, to);

      const line = L.polyline(
        [
          [from.lat, from.lng],
          [to.lat, to.lng],
        ],
        {
          color: isFlight ? "#FF8A2B" : "#12106B",
          weight: isFlight ? 3 : 4,
          opacity: 0.85,
          dashArray: isFlight ? "8 8" : undefined,
        }
      ).addTo(map);

      const modeLabel = getTravelModeMeta(from.mode_to_next).label;
      line.bindTooltip(
        `${from.name} → ${to.name} (${modeLabel}${
          est ? `, ${est.label}` : ""
        })`,
        { sticky: true }
      );
    }

    // Draw markers
    mappableStops.forEach((stop, index) => {
      const bg =
        stop.kind === "origin"
          ? "#16A34A"
          : stop.kind === "destination"
          ? "#FF8A2B"
          : "#12106B";

      const icon = L.divIcon({
        className: "tripsplit-map-pin",
        html: `<div style="background:${bg};color:#fff;width:28px;height:28px;border-radius:9999px;display:flex;align-items:center;justify-content:center;font-weight:700;font-size:12px;border:2px solid #fff;box-shadow:0 2px 6px rgba(0,0,0,0.35);">${
          index + 1
        }</div>`,
        iconSize: [28, 28],
        iconAnchor: [14, 14],
      });

      const marker = L.marker([stop.lat, stop.lng], { icon }).addTo(map);
      marker.bindPopup(
        `<div style="font-family:Inter,sans-serif;min-width:140px;"><strong>${stop.name}</strong><br/><span style="font-size:11px;color:#64748b;text-transform:uppercase;">${stop.kind}</span>${
          stop.notes ? `<p style="margin:4px 0 0;font-size:12px;">${stop.notes}</p>` : ""
        }</div>`
      );
      bounds.extend([stop.lat, stop.lng]);
    });

    if (mappableStops.length === 1) {
      map.setView([mappableStops[0]!.lat, mappableStops[0]!.lng], 11);
    } else {
      map.fitBounds(bounds, { padding: [36, 36] });
    }

    return () => {
      map.remove();
      mapRef.current = null;
    };
  }, [mappableStops]);

  if (mappableStops.length === 0) {
    return (
      <div
        className={`${className} rounded-2xl border border-dashed border-border bg-muted/30 flex flex-col items-center justify-center p-6 text-center gap-2`}
      >
        <MapPin className="size-7 text-muted-foreground" />
        <p className="text-sm font-medium">No geocoded stops to display yet</p>
        <p className="text-xs text-muted-foreground max-w-xs">
          Edit a stop and pick a place from search suggestions to see your route
          on the OpenStreetMap canvas.
        </p>
      </div>
    );
  }

  return (
    <div className="space-y-1.5">
      <div
        ref={containerRef}
        className={`${className} rounded-2xl border border-border overflow-hidden z-0`}
      />
      <p className="text-[11px] text-muted-foreground px-1">
        Solid lines show road/rail/walk legs; dashed orange lines show flights.
        Stops without coordinates are skipped on the map.
      </p>
    </div>
  );
}
