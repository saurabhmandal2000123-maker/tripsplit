"use client";

import * as React from "react";
import dynamic from "next/dynamic";
import {
  DndContext,
  closestCenter,
  KeyboardSensor,
  PointerSensor,
  useSensor,
  useSensors,
  type DragEndEvent,
} from "@dnd-kit/core";
import {
  SortableContext,
  sortableKeyboardCoordinates,
  useSortable,
  verticalListSortingStrategy,
} from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import {
  ArrowDown,
  ArrowUp,
  Clock,
  GripVertical,
  Map as MapIcon,
  List,
  Pencil,
  Plus,
  Trash2,
} from "lucide-react";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Skeleton } from "@/components/ui/skeleton";
import { TravelModeIcon } from "@/components/trip/category-icon";
import { StopSheet } from "@/components/trip/stop-sheet";
import { estimateLegTravel, TRAVEL_MODES } from "@/lib/trip-ui-helpers";
import { sortStops } from "@/lib/route/positions";
import { apiFetch, ApiClientError } from "@/lib/client/api";
import type { Member, Stop, TravelMode, Trip } from "@/lib/types";
import { toast } from "sonner";

const RouteMap = dynamic(
  () => import("@/components/trip/route-map").then((m) => m.RouteMap),
  {
    ssr: false,
    loading: () => <Skeleton className="h-80 w-full rounded-2xl" />,
  }
);

interface RouteViewProps {
  trip: Trip;
  me: Member;
  stops: Stop[];
  onMutated: () => void;
  renderStopExtra?: (stop: Stop) => React.ReactNode;
}

function LegConnector({
  fromStop,
  toStop,
  canEdit,
  highlightChooseMode,
  onChangeMode,
  onAddStopAfter,
}: {
  fromStop: Stop;
  toStop: Stop;
  canEdit: boolean;
  highlightChooseMode: boolean;
  onChangeMode: (stop: Stop, mode: TravelMode) => void;
  onAddStopAfter: (stop: Stop) => void;
}) {
  const estimate = estimateLegTravel(fromStop, toStop);

  return (
    <div className="relative pl-6 sm:pl-8 py-2.5">
      <div
        className={`absolute left-[18px] sm:left-[22px] inset-y-0 w-0.5 ${
          fromStop.mode_to_next === "flight"
            ? "border-l-2 border-dashed border-accent bg-transparent"
            : "bg-border"
        }`}
      />
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-dashed border-border bg-muted/30 px-3 py-2">
        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex items-center gap-1.5">
            <TravelModeIcon
              mode={fromStop.mode_to_next}
              className="size-4 text-primary dark:text-accent"
            />
            {canEdit ? (
              <select
                aria-label={`Travel mode from ${fromStop.name} to ${toStop.name}`}
                value={fromStop.mode_to_next ?? "car"}
                onChange={(e) =>
                  onChangeMode(fromStop, e.target.value as TravelMode)
                }
                className="min-h-8 rounded-lg border border-input bg-card px-2 text-xs font-semibold"
              >
                {TRAVEL_MODES.map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.label}
                  </option>
                ))}
              </select>
            ) : (
              <Badge variant="secondary" className="text-xs">
                {TRAVEL_MODES.find((m) => m.id === fromStop.mode_to_next)?.label ??
                  "Car / Cab"}
              </Badge>
            )}
          </div>

          {highlightChooseMode && (
            <Badge className="bg-accent text-accent-foreground text-[10px]">
              Choose mode
            </Badge>
          )}

          {estimate && (
            <span className="text-[11px] text-muted-foreground">
              {estimate.label} (estimate)
            </span>
          )}
        </div>

        {canEdit && (
          <Button
            type="button"
            variant="ghost"
            size="sm"
            onClick={() => onAddStopAfter(fromStop)}
            className="h-8 rounded-lg px-2.5 text-xs font-medium text-primary dark:text-accent hover:bg-primary/10"
          >
            <Plus className="size-3.5 mr-1" />
            Add stop after {fromStop.name}
          </Button>
        )}
      </div>
    </div>
  );
}

function SortableStopCard({
  stop,
  index,
  totalMiddle,
  middleIndex,
  canEdit,
  onEdit,
  onDelete,
  onMove,
  extra,
}: {
  stop: Stop;
  index: number;
  totalMiddle: number;
  middleIndex: number;
  canEdit: boolean;
  onEdit: (stop: Stop) => void;
  onDelete: (stop: Stop) => void;
  onMove: (stop: Stop, targetIndex: number) => void;
  extra?: React.ReactNode;
}) {
  const isMiddle = stop.kind === "stop";
  const {
    attributes,
    listeners,
    setNodeRef,
    transform,
    transition,
    isDragging,
  } = useSortable({ id: stop.id, disabled: !isMiddle || !canEdit });

  const style = {
    transform: CSS.Transform.toString(transform),
    transition,
  };

  const badgeColor =
    stop.kind === "origin"
      ? "bg-success text-white"
      : stop.kind === "destination"
      ? "bg-accent text-accent-foreground"
      : "bg-primary text-primary-foreground";

  return (
    <div
      ref={setNodeRef}
      style={style}
      className={isDragging ? "opacity-60 z-20 relative" : ""}
    >
      <Card className="rounded-xl">
        <CardContent className="p-3.5 sm:p-4 space-y-2.5">
          <div className="flex items-start justify-between gap-2">
            <div className="flex items-start gap-2.5 min-w-0">
              {isMiddle && canEdit && (
                <button
                  type="button"
                  {...attributes}
                  {...listeners}
                  aria-label={`Drag to reorder ${stop.name}`}
                  className="mt-1 cursor-grab active:cursor-grabbing text-muted-foreground hover:text-foreground touch-none p-1"
                >
                  <GripVertical className="size-4" />
                </button>
              )}

              <span
                className={`size-7 rounded-full flex items-center justify-center text-xs font-bold shrink-0 mt-0.5 ${badgeColor}`}
              >
                {index + 1}
              </span>

              <div className="min-w-0 space-y-1">
                <div className="flex flex-wrap items-center gap-1.5">
                  <h3 className="font-semibold text-base truncate">
                    {stop.name}
                  </h3>
                  <Badge variant="outline" className="text-[10px] capitalize">
                    {stop.kind}
                  </Badge>
                </div>

                {(stop.arrival_at || stop.departure_at || stop.stay_minutes) && (
                  <p className="text-xs text-muted-foreground flex flex-wrap items-center gap-x-3 gap-y-0.5">
                    {stop.arrival_at && (
                      <span>
                        Arr:{" "}
                        {new Date(stop.arrival_at).toLocaleString([], {
                          month: "short",
                          day: "numeric",
                          hour: "2-digit",
                          minute: "2-digit",
                        })}
                      </span>
                    )}
                    {stop.departure_at && (
                      <span>
                        Dep:{" "}
                        {new Date(stop.departure_at).toLocaleString([], {
                          month: "short",
                          day: "numeric",
                          hour: "2-digit",
                          minute: "2-digit",
                        })}
                      </span>
                    )}
                    {stop.stay_minutes !== null && stop.stay_minutes > 0 && (
                      <span className="inline-flex items-center gap-1">
                        <Clock className="size-3" />
                        {stop.stay_minutes} min stay
                      </span>
                    )}
                  </p>
                )}

                {stop.notes && (
                  <p className="text-xs text-muted-foreground">{stop.notes}</p>
                )}
              </div>
            </div>

            {canEdit && (
              <div className="flex items-center gap-0.5 shrink-0">
                {isMiddle && (
                  <>
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon"
                      disabled={middleIndex <= 0}
                      aria-label={`Move ${stop.name} up`}
                      onClick={() => onMove(stop, index - 1)}
                      className="size-9 rounded-lg"
                    >
                      <ArrowUp className="size-4" />
                    </Button>
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon"
                      disabled={middleIndex >= totalMiddle - 1}
                      aria-label={`Move ${stop.name} down`}
                      onClick={() => onMove(stop, index + 1)}
                      className="size-9 rounded-lg"
                    >
                      <ArrowDown className="size-4" />
                    </Button>
                  </>
                )}
                <Button
                  type="button"
                  variant="ghost"
                  size="icon"
                  aria-label={`Edit ${stop.name}`}
                  onClick={() => onEdit(stop)}
                  className="size-9 rounded-lg"
                >
                  <Pencil className="size-4" />
                </Button>
                {isMiddle && (
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon"
                    aria-label={`Delete ${stop.name}`}
                    onClick={() => onDelete(stop)}
                    className="size-9 rounded-lg text-destructive hover:text-destructive"
                  >
                    <Trash2 className="size-4" />
                  </Button>
                )}
              </div>
            )}
          </div>

          {extra}
        </CardContent>
      </Card>
    </div>
  );
}

export function RouteView({
  trip,
  me,
  stops,
  onMutated,
  renderStopExtra,
}: RouteViewProps) {
  const orderedStops = React.useMemo(() => sortStops(stops), [stops]);
  const middleStops = React.useMemo(
    () => orderedStops.filter((s) => s.kind === "stop"),
    [orderedStops]
  );

  const [viewMode, setViewMode] = React.useState<"timeline" | "map">("timeline");
  const [sheetOpen, setSheetOpen] = React.useState(false);
  const [editingStop, setEditingStop] = React.useState<Stop | null>(null);
  const [afterStop, setAfterStop] = React.useState<Stop | null>(null);
  const [recentlyAddedId, setRecentlyAddedId] = React.useState<string | null>(
    null
  );

  const canEdit =
    trip.status === "active" && (me.role === "admin" || me.left_at === null);

  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 6 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates })
  );

  const handleModeChange = async (stop: Stop, nextMode: TravelMode) => {
    try {
      await apiFetch(`/api/trips/${trip.id}/stops/${stop.id}`, {
        method: "PATCH",
        tripId: trip.id,
        body: JSON.stringify({
          mode_to_next: nextMode,
          expected_version: stop.version,
        }),
      });
      if (stop.id === recentlyAddedId) {
        setRecentlyAddedId(null);
      }
      toast.success(`Updated travel mode from ${stop.name}`);
      onMutated();
    } catch (err) {
      if (err instanceof ApiClientError && err.status === 409) {
        toast.error("Someone else updated this stop. Refreshing route...");
        onMutated();
        return;
      }
      toast.error(
        err instanceof ApiClientError
          ? err.message
          : "Failed to change travel mode"
      );
    }
  };

  const handleMoveStop = async (stop: Stop, targetIndex: number) => {
    try {
      await apiFetch(`/api/trips/${trip.id}/stops/${stop.id}/move`, {
        method: "POST",
        tripId: trip.id,
        body: JSON.stringify({
          target_index: targetIndex,
          expected_version: stop.version,
        }),
      });
      onMutated();
    } catch (err) {
      if (err instanceof ApiClientError && err.status === 409) {
        toast.error("Route was modified concurrently. Syncing latest order...");
        onMutated();
        return;
      }
      toast.error(
        err instanceof ApiClientError ? err.message : "Failed to reorder stop"
      );
    }
  };

  const handleDeleteStop = async (stop: Stop) => {
    try {
      await apiFetch(
        `/api/trips/${trip.id}/stops/${stop.id}?version=${stop.version}`,
        {
          method: "DELETE",
          tripId: trip.id,
        }
      );
      toast.success(`Removed stop "${stop.name}"`);
      onMutated();
    } catch (err) {
      toast.error(
        err instanceof ApiClientError ? err.message : "Failed to delete stop"
      );
    }
  };

  const handleDragEnd = (event: DragEndEvent) => {
    const { active, over } = event;
    if (!over || active.id === over.id) return;
    const activeStop = orderedStops.find((s) => s.id === active.id);
    const overIdx = orderedStops.findIndex((s) => s.id === over.id);
    if (!activeStop || activeStop.kind !== "stop" || overIdx === -1) return;
    const clampedIdx = Math.max(1, Math.min(orderedStops.length - 2, overIdx));
    void handleMoveStop(activeStop, clampedIdx);
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-xl font-bold tracking-tight">Route &amp; Stops</h2>
          <p className="text-sm text-muted-foreground">
            {orderedStops.length} stops · insert stops anywhere or change leg modes
          </p>
        </div>

        <div className="flex items-center gap-2">
          <div className="inline-flex rounded-xl border border-border p-0.5 bg-muted/50">
            <button
              type="button"
              onClick={() => setViewMode("timeline")}
              className={`min-h-9 inline-flex items-center gap-1.5 rounded-lg px-3 text-xs font-semibold transition-colors ${
                viewMode === "timeline"
                  ? "bg-card text-foreground shadow-xs"
                  : "text-muted-foreground"
              }`}
            >
              <List className="size-3.5" />
              Timeline
            </button>
            <button
              type="button"
              onClick={() => setViewMode("map")}
              className={`min-h-9 inline-flex items-center gap-1.5 rounded-lg px-3 text-xs font-semibold transition-colors ${
                viewMode === "map"
                  ? "bg-card text-foreground shadow-xs"
                  : "text-muted-foreground"
              }`}
            >
              <MapIcon className="size-3.5" />
              Map
            </button>
          </div>

          {canEdit && (
            <Button
              type="button"
              onClick={() => {
                setEditingStop(null);
                setAfterStop(orderedStops[orderedStops.length - 2] ?? null);
                setSheetOpen(true);
              }}
              className="min-h-10 rounded-xl bg-primary text-primary-foreground text-xs font-semibold"
            >
              <Plus className="size-4 mr-1" />
              Add Stop
            </Button>
          )}
        </div>
      </div>

      {viewMode === "map" ? (
        <RouteMap stops={orderedStops} className="h-[440px] w-full" />
      ) : (
        <div className="grid gap-6 lg:grid-cols-[1.2fr_0.9fr] lg:items-start">
          <div>
            <DndContext
              sensors={sensors}
              collisionDetection={closestCenter}
              onDragEnd={handleDragEnd}
            >
              <SortableContext
                items={middleStops.map((s) => s.id)}
                strategy={verticalListSortingStrategy}
              >
                {orderedStops.map((stop, idx) => {
                  const nextStop = orderedStops[idx + 1];
                  const middleIdx =
                    stop.kind === "stop"
                      ? middleStops.findIndex((m) => m.id === stop.id)
                      : -1;
                  return (
                    <React.Fragment key={stop.id}>
                      <SortableStopCard
                        stop={stop}
                        index={idx}
                        middleIndex={middleIdx}
                        totalMiddle={middleStops.length}
                        canEdit={canEdit}
                        onEdit={(s) => {
                          setEditingStop(s);
                          setAfterStop(null);
                          setSheetOpen(true);
                        }}
                        onDelete={handleDeleteStop}
                        onMove={handleMoveStop}
                        extra={renderStopExtra?.(stop)}
                      />

                      {nextStop && (
                        <LegConnector
                          fromStop={stop}
                          toStop={nextStop}
                          canEdit={canEdit}
                          highlightChooseMode={stop.id === recentlyAddedId}
                          onChangeMode={handleModeChange}
                          onAddStopAfter={(anchor) => {
                            setEditingStop(null);
                            setAfterStop(anchor);
                            setSheetOpen(true);
                          }}
                        />
                      )}
                    </React.Fragment>
                  );
                })}
              </SortableContext>
            </DndContext>
          </div>

          <div className="hidden lg:block sticky top-20">
            <RouteMap stops={orderedStops} className="h-[460px] w-full" />
          </div>
        </div>
      )}

      <StopSheet
        open={sheetOpen}
        onOpenChange={setSheetOpen}
        tripId={trip.id}
        editingStop={editingStop}
        afterStop={afterStop}
        onSaved={(newId) => {
          if (newId) setRecentlyAddedId(newId);
          onMutated();
        }}
      />
    </div>
  );
}
