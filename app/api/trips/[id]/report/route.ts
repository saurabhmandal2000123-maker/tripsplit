import { apiError, apiOk } from "@/lib/api-response";
import { getTripSnapshot } from "@/lib/db/trips";
import { MissingSupabaseConfigError } from "@/lib/supabase/server";

type RouteContext = { params: Promise<{ id: string }> };

export async function GET(req: Request, context: RouteContext) {
  const { id: tripId } = await context.params;
  const { searchParams } = new URL(req.url);
  const code = searchParams.get("code")?.trim().toUpperCase();

  if (!code) {
    return apiError("UNAUTHORIZED", "Join code is required for read-only report", 401);
  }

  try {
    const snapshot = await getTripSnapshot(tripId, null);
    if (!snapshot) {
      return apiError("TRIP_NOT_FOUND", "Trip not found", 404);
    }
    if (snapshot.trip.join_code !== code) {
      return apiError("FORBIDDEN", "Invalid share code for this trip report", 403);
    }

    return apiOk(snapshot);
  } catch (err) {
    if (err instanceof MissingSupabaseConfigError) {
      return apiError("CONFIG_MISSING", err.message, 503);
    }
    return apiError(
      "INTERNAL_ERROR",
      err instanceof Error ? err.message : "Failed to load trip report",
      500
    );
  }
}
