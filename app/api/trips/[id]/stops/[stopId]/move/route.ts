import { apiError, apiOk, fromZodError } from "@/lib/api-response";
import {
  assertActiveMember,
  assertActiveTrip,
  authenticateTripMember,
} from "@/lib/auth";
import { computeMovePosition } from "@/lib/route/positions";
import { getSupabaseAdmin, MissingSupabaseConfigError } from "@/lib/supabase/server";
import { moveStopSchema } from "@/lib/validators";
import type { Stop } from "@/lib/types";

type RouteContext = { params: Promise<{ id: string; stopId: string }> };

export async function POST(req: Request, context: RouteContext) {
  const { id: tripId, stopId } = await context.params;

  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return apiError("INVALID_JSON", "Request body must be valid JSON", 400);
  }

  const parsed = moveStopSchema.safeParse(body);
  if (!parsed.success) {
    return fromZodError(parsed.error);
  }

  try {
    const auth = await authenticateTripMember(req, tripId);
    if (!auth.ok) return auth.response;

    const tripErr = assertActiveTrip(auth.trip);
    if (tripErr) return tripErr;

    if (auth.member.role !== "admin") {
      const memberErr = assertActiveMember(auth.member);
      if (memberErr) return memberErr;
    }

    const supabase = getSupabaseAdmin();
    const { data: stops, error: stopsErr } = await supabase
      .from("stops")
      .select("*")
      .eq("trip_id", tripId)
      .returns<Stop[]>();

    if (stopsErr || !stops) {
      return apiError("DB_ERROR", stopsErr?.message ?? "Failed to load stops", 500);
    }

    let moveCalc;
    try {
      moveCalc = computeMovePosition(stops, stopId, parsed.data.target_index);
    } catch (err) {
      return apiError(
        "INVALID_MOVE",
        err instanceof Error ? err.message : "Cannot move stop",
        400
      );
    }

    const { data: rpcData, error: rpcErr } = await supabase.rpc("move_stop", {
      p_trip_id: tripId,
      p_stop_id: stopId,
      p_new_position: moveCalc.position,
      p_expected_version: parsed.data.expected_version,
      p_actor_id: auth.member.id,
      p_needs_rebalance: moveCalc.needsRebalance,
    });

    if (rpcErr) {
      if (rpcErr.message.includes("CONFLICT:version_mismatch")) {
        const latest = stops.find((s) => s.id === stopId) ?? null;
        return apiError(
          "CONFLICT",
          "Stop was modified concurrently while reordering.",
          409,
          { latest }
        );
      }
      return apiError("DB_ERROR", rpcErr.message, 500);
    }

    const result = rpcData as { stop: Stop; revision: number };
    return apiOk({
      stop: result.stop,
      revision: Number(result.revision),
    });
  } catch (err) {
    if (err instanceof MissingSupabaseConfigError) {
      return apiError("CONFIG_MISSING", err.message, 503);
    }
    return apiError(
      "INTERNAL_ERROR",
      err instanceof Error ? err.message : "Failed to move stop",
      500
    );
  }
}
