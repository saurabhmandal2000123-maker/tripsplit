import { z } from "zod";
import { apiError, apiOk, fromZodError } from "@/lib/api-response";
import { assertAdmin, authenticateTripMember } from "@/lib/auth";
import { bumpTripRevision } from "@/lib/db/trips";
import { getSupabaseAdmin, MissingSupabaseConfigError } from "@/lib/supabase/server";
import type { Trip } from "@/lib/types";

type RouteContext = { params: Promise<{ id: string }> };

const closeSchema = z.object({
  action: z.enum(["close", "reopen"]),
});

export async function POST(req: Request, context: RouteContext) {
  const { id: tripId } = await context.params;

  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return apiError("INVALID_JSON", "Request body must be valid JSON", 400);
  }

  const parsed = closeSchema.safeParse(body);
  if (!parsed.success) {
    return fromZodError(parsed.error);
  }

  try {
    const auth = await authenticateTripMember(req, tripId);
    if (!auth.ok) return auth.response;

    const adminErr = assertAdmin(auth.member);
    if (adminErr) return adminErr;

    const nextStatus = parsed.data.action === "close" ? "closed" : "active";
    const closedAt =
      parsed.data.action === "close" ? new Date().toISOString() : null;

    const supabase = getSupabaseAdmin();
    const { data: trip, error: updErr } = await supabase
      .from("trips")
      .update({ status: nextStatus, closed_at: closedAt })
      .eq("id", tripId)
      .select("*")
      .single<Trip>();

    if (updErr || !trip) {
      return apiError(
        "DB_ERROR",
        updErr?.message ?? "Failed to update trip status",
        500
      );
    }

    const revision = await bumpTripRevision(
      tripId,
      auth.member.id,
      nextStatus === "closed" ? "trip_closed" : "trip_reopened",
      nextStatus === "closed"
        ? `${auth.member.name} closed the trip for settlement`
        : `${auth.member.name} reopened the trip`,
      { status: nextStatus }
    );

    return apiOk({
      trip: { ...trip, revision },
      revision,
    });
  } catch (err) {
    if (err instanceof MissingSupabaseConfigError) {
      return apiError("CONFIG_MISSING", err.message, 503);
    }
    return apiError(
      "INTERNAL_ERROR",
      err instanceof Error ? err.message : "Failed to change trip status",
      500
    );
  }
}
