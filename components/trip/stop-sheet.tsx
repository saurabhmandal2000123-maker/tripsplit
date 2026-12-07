"use client";

import * as React from "react";
import { AlertTriangle, Loader2, MapPin, Search } from "lucide-react";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { TravelModeIcon } from "@/components/trip/category-icon";
import { TRAVEL_MODES } from "@/lib/trip-ui-helpers";
import { apiFetch, ApiClientError } from "@/lib/client/api";
import type { Stop, TravelMode } from "@/lib/types";
import { toast } from "sonner";

interface GeocodeItem {
  name: string;
  display_name: string;
  lat: number;
  lng: number;
}

interface StopSheetProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  tripId: string;
  editingStop: Stop | null;
  afterStop: Stop | null;
  onSaved: (newStopId?: string) => void;
}

function toDatetimeLocalValue(iso: string | null): string {
  if (!iso) return "";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(
    d.getHours()
  )}:${pad(d.getMinutes())}`;
}

export function StopSheet({
  open,
  onOpenChange,
  tripId,
  editingStop,
  afterStop,
  onSaved,
}: StopSheetProps) {
  const [name, setName] = React.useState("");
  const [lat, setLat] = React.useState<number | null>(null);
  const [lng, setLng] = React.useState<number | null>(null);
  const [arrivalLocal, setArrivalLocal] = React.useState("");
  const [departureLocal, setDepartureLocal] = React.useState("");
  const [stayMinutes, setStayMinutes] = React.useState("");
  const [notes, setNotes] = React.useState("");
  const [modeToNext, setModeToNext] = React.useState<TravelMode>("car");

  const [geoQuery, setGeoQuery] = React.useState("");
  const [geoResults, setGeoResults] = React.useState<GeocodeItem[]>([]);
  const [geoLoading, setGeoLoading] = React.useState(false);
  const [geoDegraded, setGeoDegraded] = React.useState(false);

  const [saving, setSaving] = React.useState(false);
  const [conflictLatest, setConflictLatest] = React.useState<Stop | null>(null);

  React.useEffect(() => {
    if (!open) return;
    setConflictLatest(null);
    setGeoResults([]);
    setGeoDegraded(false);

    if (editingStop) {
      setName(editingStop.name);
      setGeoQuery(editingStop.name);
      setLat(editingStop.lat);
      setLng(editingStop.lng);
      setArrivalLocal(toDatetimeLocalValue(editingStop.arrival_at));
      setDepartureLocal(toDatetimeLocalValue(editingStop.departure_at));
      setStayMinutes(
        editingStop.stay_minutes !== null ? String(editingStop.stay_minutes) : ""
      );
      setNotes(editingStop.notes ?? "");
      setModeToNext(editingStop.mode_to_next ?? "car");
    } else {
      setName("");
      setGeoQuery("");
      setLat(null);
      setLng(null);
      setArrivalLocal("");
      setDepartureLocal("");
      setStayMinutes("");
      setNotes("");
      setModeToNext(afterStop?.mode_to_next ?? "car");
    }
  }, [open, editingStop, afterStop]);

  // Debounced Nominatim geocode search (respects 1 req/sec)
  React.useEffect(() => {
    if (!open) return;
    const q = geoQuery.trim();
    if (q.length < 2 || q === name) {
      setGeoResults([]);
      return;
    }

    const timer = setTimeout(async () => {
      setGeoLoading(true);
      try {
        const res = await apiFetch<{ results: GeocodeItem[]; degraded: boolean }>(
          `/api/geocode?q=${encodeURIComponent(q)}`
        );
        setGeoResults(res.results);
        setGeoDegraded(res.degraded);
      } catch {
        setGeoDegraded(true);
        setGeoResults([]);
      } finally {
        setGeoLoading(false);
      }
    }, 650);

    return () => clearTimeout(timer);
  }, [geoQuery, open, name]);

  const submitStop = async (overrideVersion?: number) => {
    if (!name.trim()) {
      toast.error("Please enter a stop name");
      return;
    }

    setSaving(true);
    try {
      const arrivalIso = arrivalLocal
        ? new Date(arrivalLocal).toISOString()
        : null;
      const departureIso = departureLocal
        ? new Date(departureLocal).toISOString()
        : null;
      const stayInt = stayMinutes.trim() ? Number(stayMinutes) : null;

      if (editingStop) {
        await apiFetch(`/api/trips/${tripId}/stops/${editingStop.id}`, {
          method: "PATCH",
          tripId,
          body: JSON.stringify({
            name: name.trim(),
            lat,
            lng,
            arrival_at: arrivalIso,
            departure_at: departureIso,
            stay_minutes:
              stayInt !== null && Number.isFinite(stayInt) ? stayInt : null,
            notes: notes.trim(),
            ...(editingStop.kind !== "destination"
              ? { mode_to_next: modeToNext }
              : {}),
            expected_version: overrideVersion ?? editingStop.version,
          }),
        });
        toast.success(`Updated "${name.trim()}"`);
        setConflictLatest(null);
        onSaved();
        onOpenChange(false);
      } else {
        const res = await apiFetch<{ stop: Stop }>(`/api/trips/${tripId}/stops`, {
          method: "POST",
          tripId,
          body: JSON.stringify({
            name: name.trim(),
            lat,
            lng,
            after_stop_id: afterStop?.id,
            arrival_at: arrivalIso,
            departure_at: departureIso,
            stay_minutes:
              stayInt !== null && Number.isFinite(stayInt) ? stayInt : null,
            notes: notes.trim(),
            mode_to_next: modeToNext,
          }),
        });
        toast.success(`Added stop "${res.stop.name}"`);
        onSaved(res.stop.id);
        onOpenChange(false);
      }
    } catch (err) {
      if (
        err instanceof ApiClientError &&
        err.status === 409 &&
        err.code === "CONFLICT"
      ) {
        const details = err.details as { latest?: Stop } | undefined;
        if (details?.latest) {
          setConflictLatest(details.latest);
          return;
        }
      }
      toast.error(
        err instanceof ApiClientError ? err.message : "Failed to save stop"
      );
    } finally {
      setSaving(false);
    }
  };

  const isDestination = editingStop?.kind === "destination";

  return (
    <>
      <Sheet open={open} onOpenChange={onOpenChange}>
        <SheetContent
          side="bottom"
          className="max-h-[92vh] overflow-y-auto rounded-t-2xl sm:max-w-lg sm:mx-auto sm:rounded-2xl sm:bottom-4 p-0"
        >
          <SheetHeader className="border-b border-border px-5 py-4 sticky top-0 bg-popover z-10">
            <SheetTitle className="text-lg">
              {editingStop
                ? `Edit ${editingStop.kind === "origin" ? "Origin" : editingStop.kind === "destination" ? "Destination" : "Stop"}`
                : afterStop
                ? `Add Stop after ${afterStop.name}`
                : "Add Stop"}
            </SheetTitle>
            <SheetDescription>
              Search OpenStreetMap places or type any stop name manually.
            </SheetDescription>
          </SheetHeader>

          <form
            onSubmit={(e) => {
              e.preventDefault();
              void submitStop();
            }}
            className="p-5 space-y-4"
          >
            {/* Place search + manual name */}
            <div className="space-y-1.5">
              <Label htmlFor="stop-search">Search place (optional)</Label>
              <div className="relative">
                <Search className="size-4 text-muted-foreground absolute left-3 top-1/2 -translate-y-1/2" />
                <Input
                  id="stop-search"
                  placeholder="Search city or landmark (e.g. Ajmer, Pushkar)..."
                  value={geoQuery}
                  onChange={(e) => {
                    setGeoQuery(e.target.value);
                    if (!editingStop) {
                      setName(e.target.value);
                    }
                  }}
                  className="pl-9 min-h-11 rounded-xl"
                />
                {geoLoading && (
                  <Loader2 className="size-4 animate-spin text-muted-foreground absolute right-3 top-1/2 -translate-y-1/2" />
                )}
              </div>

              {geoResults.length > 0 && (
                <div className="rounded-xl border border-border bg-card divide-y divide-border max-h-44 overflow-y-auto shadow-sm">
                  {geoResults.map((item, idx) => (
                    <button
                      key={`${item.lat}-${item.lng}-${idx}`}
                      type="button"
                      onClick={() => {
                        setName(item.name);
                        setGeoQuery(item.name);
                        setLat(item.lat);
                        setLng(item.lng);
                        setGeoResults([]);
                      }}
                      className="w-full px-3 py-2.5 text-left hover:bg-muted transition-colors flex items-start gap-2"
                    >
                      <MapPin className="size-4 text-accent shrink-0 mt-0.5" />
                      <div className="min-w-0">
                        <p className="text-sm font-medium truncate">
                          {item.name}
                        </p>
                        <p className="text-[11px] text-muted-foreground truncate">
                          {item.display_name}
                        </p>
                      </div>
                    </button>
                  ))}
                </div>
              )}

              {geoDegraded && (
                <p className="text-[11px] text-muted-foreground">
                  Place search temporarily unavailable — manual entry works normally.
                </p>
              )}
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="stop-name">Stop name</Label>
              <div className="flex items-center gap-2">
                <Input
                  id="stop-name"
                  required
                  maxLength={160}
                  placeholder="e.g. Ajmer"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  className="min-h-11 rounded-xl"
                />
                {lat !== null && lng !== null && (
                  <span className="text-[11px] font-mono text-success shrink-0">
                    GPS linked
                  </span>
                )}
              </div>
            </div>

            <div className="grid gap-3 sm:grid-cols-2">
              <div className="space-y-1.5">
                <Label htmlFor="stop-arrival">Planned arrival</Label>
                <Input
                  id="stop-arrival"
                  type="datetime-local"
                  value={arrivalLocal}
                  onChange={(e) => setArrivalLocal(e.target.value)}
                  className="min-h-11 rounded-xl"
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="stop-departure">Planned departure</Label>
                <Input
                  id="stop-departure"
                  type="datetime-local"
                  value={departureLocal}
                  onChange={(e) => setDepartureLocal(e.target.value)}
                  className="min-h-11 rounded-xl"
                />
              </div>
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="stop-stay">Stay duration (minutes, optional)</Label>
              <Input
                id="stop-stay"
                type="number"
                min={0}
                placeholder="e.g. 120"
                value={stayMinutes}
                onChange={(e) => setStayMinutes(e.target.value)}
                className="min-h-11 rounded-xl"
              />
            </div>

            {!isDestination && (
              <div className="space-y-2">
                <Label>Travel mode to next stop</Label>
                <div className="grid grid-cols-3 gap-2">
                  {TRAVEL_MODES.map((m) => {
                    const active = modeToNext === m.id;
                    return (
                      <button
                        key={m.id}
                        type="button"
                        onClick={() => setModeToNext(m.id)}
                        className={`min-h-11 flex items-center justify-center gap-1.5 rounded-xl border px-2.5 py-2 text-xs font-semibold transition-colors ${
                          active
                            ? "border-primary bg-primary text-primary-foreground"
                            : "border-border bg-background text-muted-foreground hover:bg-muted"
                        }`}
                      >
                        <TravelModeIcon mode={m.id} className="size-4" />
                        <span className="truncate">{m.label.split(" ")[0]}</span>
                      </button>
                    );
                  })}
                </div>
              </div>
            )}

            <div className="space-y-1.5">
              <Label htmlFor="stop-notes">Notes (optional)</Label>
              <Textarea
                id="stop-notes"
                rows={2}
                maxLength={1000}
                placeholder="Dargah visit, lunch stop, hotel check-in 2 PM..."
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                className="rounded-xl"
              />
            </div>

            <div className="flex gap-2 pt-2">
              <Button
                type="button"
                variant="outline"
                onClick={() => onOpenChange(false)}
                className="min-h-12 flex-1 rounded-xl"
              >
                Cancel
              </Button>
              <Button
                type="submit"
                disabled={saving}
                className="min-h-12 flex-[2] rounded-xl bg-primary text-primary-foreground font-semibold"
              >
                {saving ? (
                  <>
                    <Loader2 className="size-4 mr-2 animate-spin" />
                    Saving...
                  </>
                ) : editingStop ? (
                  "Save Stop"
                ) : (
                  "Add Stop"
                )}
              </Button>
            </div>
          </form>
        </SheetContent>
      </Sheet>

      <Dialog
        open={Boolean(conflictLatest)}
        onOpenChange={(v) => !v && setConflictLatest(null)}
      >
        <DialogContent className="sm:max-w-md rounded-2xl">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2 text-warning">
              <AlertTriangle className="size-5" />
              Someone else edited this stop
            </DialogTitle>
            <DialogDescription>
              Another member updated this stop (version {conflictLatest?.version})
              while you were editing.
            </DialogDescription>
          </DialogHeader>

          {conflictLatest && (
            <div className="space-y-3 text-sm">
              <div className="rounded-xl border border-border bg-muted/40 p-3 space-y-1">
                <p className="text-xs font-semibold uppercase text-muted-foreground">
                  Latest Server Version
                </p>
                <p className="font-semibold">{conflictLatest.name}</p>
                {conflictLatest.mode_to_next && (
                  <p className="text-xs text-muted-foreground">
                    Mode to next: {conflictLatest.mode_to_next}
                  </p>
                )}
                {conflictLatest.notes && (
                  <p className="text-xs text-muted-foreground">
                    Notes: {conflictLatest.notes}
                  </p>
                )}
              </div>

              <div className="grid grid-cols-2 gap-2">
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => {
                    setConflictLatest(null);
                    onSaved();
                    onOpenChange(false);
                  }}
                  className="min-h-11 rounded-xl"
                >
                  Keep Their Version
                </Button>
                <Button
                  type="button"
                  onClick={() => submitStop(conflictLatest.version)}
                  className="min-h-11 rounded-xl bg-primary text-primary-foreground"
                >
                  Apply My Changes
                </Button>
              </div>
            </div>
          )}
        </DialogContent>
      </Dialog>
    </>
  );
}
