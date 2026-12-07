import { describe, expect, it } from "vitest";
import {
  computeInsertPosition,
  computeMovePosition,
  sortStops,
} from "@/lib/route/positions";
import { estimateLegTravel } from "@/lib/trip-ui-helpers";
import type { Stop } from "@/lib/types";

function makeStop(
  id: string,
  kind: Stop["kind"],
  name: string,
  position: number,
  lat: number | null = null,
  lng: number | null = null
): Stop {
  return {
    id,
    trip_id: "t1",
    kind,
    name,
    lat,
    lng,
    position,
    arrival_at: null,
    departure_at: null,
    stay_minutes: null,
    notes: "",
    mode_to_next: kind === "destination" ? null : "car",
    version: 1,
    updated_at: "",
    updated_by: null,
  };
}

describe("route fractional ordering & estimates", () => {
  it("inserts Ajmer between Jaipur and Pushkar while keeping order", () => {
    const delhi = makeStop("s1", "origin", "Delhi", 1000, 28.6139, 77.209);
    const jaipur = makeStop("s2", "stop", "Jaipur", 1500, 26.9124, 75.7873);
    const pushkar = makeStop("s3", "stop", "Pushkar", 1750, 26.4897, 74.5511);
    const udaipur = makeStop("s4", "destination", "Udaipur", 2000, 24.5854, 73.7125);

    const pos = computeInsertPosition([delhi, jaipur, pushkar, udaipur], jaipur.id);
    expect(pos.position).toBe(1625);
    expect(pos.needsRebalance).toBe(false);

    const ajmer = makeStop("s5", "stop", "Ajmer", pos.position);
    const ordered = sortStops([udaipur, ajmer, delhi, pushkar, jaipur]);
    expect(ordered.map((s) => s.name)).toEqual([
      "Delhi",
      "Jaipur",
      "Ajmer",
      "Pushkar",
      "Udaipur",
    ]);
  });

  it("flags rebalance when fractional gap shrinks below 1e-6", () => {
    const origin = makeStop("s1", "origin", "Origin", 1000);
    const stopA = makeStop("s2", "stop", "StopA", 1000 + 5e-7);
    const dest = makeStop("s3", "destination", "Dest", 2000);

    const pos = computeInsertPosition([origin, stopA, dest], origin.id);
    expect(pos.needsRebalance).toBe(true);
  });

  it("reorders intermediate stops without displacing origin or destination", () => {
    const origin = makeStop("s1", "origin", "Delhi", 1000);
    const jaipur = makeStop("s2", "stop", "Jaipur", 1250);
    const ajmer = makeStop("s3", "stop", "Ajmer", 1500);
    const pushkar = makeStop("s4", "stop", "Pushkar", 1750);
    const dest = makeStop("s5", "destination", "Udaipur", 2000);

    const move = computeMovePosition([origin, jaipur, ajmer, pushkar, dest], pushkar.id, 1);
    const movedPushkar = { ...pushkar, position: move.position };
    const ordered = sortStops([origin, jaipur, ajmer, movedPushkar, dest]);
    expect(ordered.map((s) => s.name)).toEqual([
      "Delhi",
      "Pushkar",
      "Jaipur",
      "Ajmer",
      "Udaipur",
    ]);
  });

  it("computes haversine distance and travel time estimate or returns null without coords", () => {
    const delhi = makeStop("s1", "origin", "Delhi", 1000, 28.6139, 77.209);
    delhi.mode_to_next = "train";
    const jaipur = makeStop("s2", "stop", "Jaipur", 1500, 26.9124, 75.7873);
    const noCoords = makeStop("s3", "stop", "NoCoords", 1750, null, null);

    const est = estimateLegTravel(delhi, jaipur);
    expect(est).not.toBeNull();
    expect(est!.distanceKm).toBeGreaterThan(200);
    expect(est!.distanceKm).toBeLessThan(350);

    expect(estimateLegTravel(delhi, noCoords)).toBeNull();
  });
});
