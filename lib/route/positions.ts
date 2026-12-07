import type { Stop } from "@/lib/types";

export interface PositionComputation {
  position: number;
  needsRebalance: boolean;
  afterStop: Stop;
  nextStop: Stop;
}

export function sortStops(stops: Stop[]): Stop[] {
  const rank = (k: Stop["kind"]) =>
    k === "origin" ? 0 : k === "stop" ? 1 : 2;
  return [...stops].sort((a, b) => {
    const rk = rank(a.kind) - rank(b.kind);
    if (rk !== 0) return rk;
    if (a.position !== b.position) return a.position - b.position;
    return a.id < b.id ? -1 : a.id > b.id ? 1 : 0;
  });
}

export function computeInsertPosition(
  stops: Stop[],
  afterStopId?: string
): PositionComputation {
  const ordered = sortStops(stops);
  if (ordered.length < 2) {
    throw new Error("Route must contain at least origin and destination stops");
  }

  let afterIdx = ordered.length - 2; // default: right before destination
  if (afterStopId) {
    const found = ordered.findIndex((s) => s.id === afterStopId);
    if (found === -1) {
      throw new Error("Anchor stop not found in this trip");
    }
    if (ordered[found]!.kind === "destination") {
      throw new Error("Cannot insert a stop after the destination");
    }
    afterIdx = found;
  }

  const afterStop = ordered[afterIdx]!;
  const nextStop = ordered[afterIdx + 1]!;
  const gap = nextStop.position - afterStop.position;
  const position = afterStop.position + gap / 2;
  const needsRebalance = Math.abs(gap) < 1e-6;

  return { position, needsRebalance, afterStop, nextStop };
}

export function computeMovePosition(
  stops: Stop[],
  stopId: string,
  targetIndex: number
): { position: number; needsRebalance: boolean } {
  const ordered = sortStops(stops);
  if (ordered.length < 3) {
    throw new Error("Need at least one intermediate stop to reorder");
  }

  const currentIdx = ordered.findIndex((s) => s.id === stopId);
  if (currentIdx === -1) {
    throw new Error("Stop not found");
  }
  if (ordered[currentIdx]!.kind !== "stop") {
    throw new Error("Origin and destination cannot be reordered");
  }

  // Clamp targetIndex within intermediate stops [1, ordered.length - 2]
  const clampedTarget = Math.max(
    1,
    Math.min(ordered.length - 2, targetIndex)
  );

  const withoutTarget = ordered.filter((s) => s.id !== stopId);
  const prev = withoutTarget[clampedTarget - 1]!;
  const next = withoutTarget[clampedTarget]!;

  const gap = next.position - prev.position;
  const position = prev.position + gap / 2;
  const needsRebalance = Math.abs(gap) < 1e-6;

  return { position, needsRebalance };
}
