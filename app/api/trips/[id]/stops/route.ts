import { apiError, apiOk, fromZodError } from "@/lib/api-response";
import {
  assertActiveMember,
  assertActiveTrip,
  authenticateTripMember,
} from "@/lib/auth";
import { computeInsertPosition } from "@/lib/route/positions";
import { getSupabaseAdmin, MissingSupabaseConfigError } from "@/lib/supabase/server";
import { createStopSchema } from "@/lib/validators";
import type { Stop } from "@/lib/types";

type RouteContext = { params: Promise<{ id: string }> };

export async function POST(req: Request, context: RouteContext) {
  const { id: tripId } = await context.params;

  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return apiError("INVALID_JSON", "Request body must be valid JSON", 400);
  }

  const parsed = createStopSchema.safeParse(body);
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
      return apiError("DB_ERROR", stopsErr?.message ?? "Failed to load route", 500);
    }

    let posCalc;
    try {
      posCalc = computeInsertPosition(stops, parsed.data.after_stop_id);
    } catch (err) {
      return apiError(
        "INVALID_STOP_POSITION",
        err instanceof Error ? err.message : "Invalid stop position",
        400
      );
    }

    const inheritedMode =
      parsed.data.mode_to_next ?? posCalc.afterStop.mode_to_next ?? "car";
    const prevMode = posCalc.afterStop.mode_to_next ?? inheritedMode;

    const { data: rpcData, error: rpcErr } = await supabase.rpc("save_stop", {
      p_payload: {
        trip_id: tripId,
        actor_id: auth.member.id,
        kind: "stop",
        name: parsed.data.name,
        lat: parsed.data.lat ?? null,
        lng: parsed.data.lng ?? null,
        position: posCalc.position,
        arrival_at: parsed.data.arrival_at ?? null,
        departure_at: parsed.data.departure_at ?? null,
        stay_minutes: parsed.data.stay_minutes ?? null,
        notes: parsed.data.notes ?? "",
        mode_to_next: inheritedMode,
        prev_stop_id: posCalc.afterStop.id,
        prev_mode_to_next: prevMode,
        needs_rebalance: posCalc.needsRebalance,
        summary: `${auth.member.name} added stop "${parsed.data.name}" after ${posCalc.afterStop.name}`,
      },
      p_expected_version: null,
    });

    if (rpcErr) {
      return apiError("DB_ERROR", rpcErr.message, 500);
    }

    const result = rpcData as { stop: Stop; revision: number };
    return apiOk(
      {
        stop: result.stop,
        revision: Number(result.revision),
      },
      201
    );
  } catch (err) {
    if (err instanceof MissingSupabaseConfigError) {
      return apiError("CONFIG_MISSING", err.message, 503);
    }
    return apiError(
      "INTERNAL_ERROR",
      err instanceof Error ? err.message : "Failed to add stop",
      500
    );
  }
}
