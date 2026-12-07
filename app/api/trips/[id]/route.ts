import { apiError, apiOk, fromZodError } from "@/lib/api-response";
import { assertAdmin, authenticateTripMember } from "@/lib/auth";
import { bumpTripRevision, getTripSnapshot } from "@/lib/db/trips";
import { getSupabaseAdmin, MissingSupabaseConfigError } from "@/lib/supabase/server";
import { updateTripSchema } from "@/lib/validators";
import type { Trip } from "@/lib/types";

type RouteContext = { params: Promise<{ id: string }> };

export async function GET(req: Request, context: RouteContext) {
  const { id } = await context.params;
  try {
    const auth = await authenticateTripMember(req, id);
    if (!auth.ok) return auth.response;

    const snapshot = await getTripSnapshot(id, auth.member);
    if (!snapshot) {
      return apiError("TRIP_NOT_FOUND", "Trip not found", 404);
    }

    return apiOk(snapshot);
  } catch (err) {
    if (err instanceof MissingSupabaseConfigError) {
      return apiError("CONFIG_MISSING", err.message, 503);
    }
    return apiError(
      "INTERNAL_ERROR",
      err instanceof Error ? err.message : "Failed to load trip",
      500
    );
  }
}

export async function PATCH(req: Request, context: RouteContext) {
  const { id } = await context.params;

  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return apiError("INVALID_JSON", "Request body must be valid JSON", 400);
  }

  const parsed = updateTripSchema.safeParse(body);
  if (!parsed.success) {
    return fromZodError(parsed.error);
  }

  try {
    const auth = await authenticateTripMember(req, id);
    if (!auth.ok) return auth.response;

    const adminErr = assertAdmin(auth.member);
    if (adminErr) return adminErr;

    const updates = parsed.data;
    const supabase = getSupabaseAdmin();

    // Lock base_currency once any active expense exists
    if (
      updates.base_currency &&
      updates.base_currency !== auth.trip.base_currency
    ) {
      const { count } = await supabase
        .from("expenses")
        .select("id", { count: "exact", head: true })
        .eq("trip_id", id)
        .is("deleted_at", null);

      if ((count ?? 0) > 0) {
        return apiError(
          "CURRENCY_LOCKED",
          "Base currency cannot be changed once expenses have been recorded.",
          409
        );
      }
    }

    const nextStart = updates.start_date ?? auth.trip.start_date;
    const nextEnd = updates.end_date ?? auth.trip.end_date;
    if (nextEnd < nextStart) {
      return apiError(
        "VALIDATION_ERROR",
        "End date must be on or after start date",
        400
      );
    }

    const { data: updatedTrip, error: updateErr } = await supabase
      .from("trips")
      .update({
        ...(updates.name !== undefined ? { name: updates.name } : {}),
        ...(updates.start_date !== undefined
          ? { start_date: updates.start_date }
          : {}),
        ...(updates.end_date !== undefined
          ? { end_date: updates.end_date }
          : {}),
        ...(updates.base_currency !== undefined
          ? { base_currency: updates.base_currency }
          : {}),
        ...(updates.timezone !== undefined
          ? { timezone: updates.timezone }
          : {}),
        ...(updates.budget_minor !== undefined
          ? { budget_minor: updates.budget_minor }
          : {}),
        ...(updates.category_budgets !== undefined
          ? { category_budgets: updates.category_budgets }
          : {}),
      })
      .eq("id", id)
      .select("*")
      .single<Trip>();

    if (updateErr || !updatedTrip) {
      return apiError(
        "DB_ERROR",
        updateErr?.message ?? "Failed to update trip",
        500
      );
    }

    const revision = await bumpTripRevision(
      id,
      auth.member.id,
      "trip_updated",
      `${auth.member.name} updated trip settings`,
      updates
    );

    return apiOk({
      trip: { ...updatedTrip, revision },
    });
  } catch (err) {
    if (err instanceof MissingSupabaseConfigError) {
      return apiError("CONFIG_MISSING", err.message, 503);
    }
    return apiError(
      "INTERNAL_ERROR",
      err instanceof Error ? err.message : "Failed to update trip",
      500
    );
  }
}
