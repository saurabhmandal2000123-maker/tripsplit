import { apiError, apiOk, fromZodError } from "@/lib/api-response";
import {
  assertActiveMember,
  assertActiveTrip,
  authenticateTripMember,
} from "@/lib/auth";
import { getSupabaseAdmin, MissingSupabaseConfigError } from "@/lib/supabase/server";
import { updateStopSchema } from "@/lib/validators";
import type { Stop } from "@/lib/types";

type RouteContext = { params: Promise<{ id: string; stopId: string }> };

async function fetchStop(tripId: string, stopId: string): Promise<Stop | null> {
  const supabase = getSupabaseAdmin();
  const { data } = await supabase
    .from("stops")
    .select("*")
    .eq("id", stopId)
    .eq("trip_id", tripId)
    .maybeSingle<Stop>();
  return data ?? null;
}

export async function PATCH(req: Request, context: RouteContext) {
  const { id: tripId, stopId } = await context.params;

  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return apiError("INVALID_JSON", "Request body must be valid JSON", 400);
  }

  const parsed = updateStopSchema.safeParse(body);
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

    const existing = await fetchStop(tripId, stopId);
    if (!existing) {
      return apiError("STOP_NOT_FOUND", "Stop not found", 404);
    }

    const updates = parsed.data;
    const payload: Record<string, unknown> = {
      id: stopId,
      trip_id: tripId,
      actor_id: auth.member.id,
    };

    if (updates.name !== undefined) payload.name = updates.name;
    if (updates.lat !== undefined) payload.lat = updates.lat;
    if (updates.lng !== undefined) payload.lng = updates.lng;
    if (updates.arrival_at !== undefined) payload.arrival_at = updates.arrival_at;
    if (updates.departure_at !== undefined) payload.departure_at = updates.departure_at;
    if (updates.stay_minutes !== undefined) payload.stay_minutes = updates.stay_minutes;
    if (updates.notes !== undefined) payload.notes = updates.notes;
    if (updates.mode_to_next !== undefined && existing.kind !== "destination") {
      payload.mode_to_next = updates.mode_to_next;
    }

    const actionDesc =
      updates.mode_to_next !== undefined && Object.keys(updates).length <= 2
        ? `${auth.member.name} changed travel mode from ${updates.name ?? existing.name} to ${updates.mode_to_next}`
        : `${auth.member.name} updated stop "${updates.name ?? existing.name}"`;
    payload.summary = actionDesc;

    const supabase = getSupabaseAdmin();
    const { data: rpcData, error: rpcErr } = await supabase.rpc("save_stop", {
      p_payload: payload,
      p_expected_version: updates.expected_version,
    });

    if (rpcErr) {
      if (rpcErr.message.includes("CONFLICT:version_mismatch")) {
        const latest = await fetchStop(tripId, stopId);
        return apiError(
          "CONFLICT",
          "Someone else edited this stop while you were working.",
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
      err instanceof Error ? err.message : "Failed to update stop",
      500
    );
  }
}

export async function DELETE(req: Request, context: RouteContext) {
  const { id: tripId, stopId } = await context.params;
  const { searchParams } = new URL(req.url);
  const versionParam = searchParams.get("version");
  const expectedVersion = versionParam ? Number(versionParam) : null;

  try {
    const auth = await authenticateTripMember(req, tripId);
    if (!auth.ok) return auth.response;

    const tripErr = assertActiveTrip(auth.trip);
    if (tripErr) return tripErr;

    if (auth.member.role !== "admin") {
      const memberErr = assertActiveMember(auth.member);
      if (memberErr) return memberErr;
    }

    const existing = await fetchStop(tripId, stopId);
    if (!existing) {
      return apiError("STOP_NOT_FOUND", "Stop not found", 404);
    }
    if (existing.kind !== "stop") {
      return apiError(
        "CANNOT_DELETE_ENDPOINT",
        "Origin and destination stops can be renamed but not deleted.",
        400
      );
    }

    const supabase = getSupabaseAdmin();
    const { data: rpcData, error: rpcErr } = await supabase.rpc(
      "delete_stop",
      {
        p_trip_id: tripId,
        p_stop_id: stopId,
        p_expected_version: expectedVersion,
        p_actor_id: auth.member.id,
      }
    );

    if (rpcErr) {
      if (rpcErr.message.includes("CONFLICT:version_mismatch")) {
        const latest = await fetchStop(tripId, stopId);
        return apiError(
          "CONFLICT",
          "Stop changed concurrently before removal.",
          409,
          { latest }
        );
      }
      return apiError("DB_ERROR", rpcErr.message, 500);
    }

    const result = rpcData as { deleted_id: string; revision: number };
    return apiOk({
      deleted_id: result.deleted_id,
      revision: Number(result.revision),
    });
  } catch (err) {
    if (err instanceof MissingSupabaseConfigError) {
      return apiError("CONFIG_MISSING", err.message, 503);
    }
    return apiError(
      "INTERNAL_ERROR",
      err instanceof Error ? err.message : "Failed to delete stop",
      500
    );
  }
}
