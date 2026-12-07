import { apiError, apiOk } from "@/lib/api-response";
import { authenticateTripMember } from "@/lib/auth";
import { bumpTripRevision } from "@/lib/db/trips";
import { getSupabaseAdmin, MissingSupabaseConfigError } from "@/lib/supabase/server";

type RouteContext = { params: Promise<{ id: string; paymentId: string }> };

export async function DELETE(req: Request, context: RouteContext) {
  const { id: tripId, paymentId } = await context.params;
  try {
    const auth = await authenticateTripMember(req, tripId);
    if (!auth.ok) return auth.response;

    const supabase = getSupabaseAdmin();
    const { data: existing } = await supabase
      .from("settlement_payments")
      .select("id")
      .eq("id", paymentId)
      .eq("trip_id", tripId)
      .maybeSingle();

    if (!existing) {
      return apiError("PAYMENT_NOT_FOUND", "Settlement payment not found", 404);
    }

    const { error: delErr } = await supabase
      .from("settlement_payments")
      .delete()
      .eq("id", paymentId)
      .eq("trip_id", tripId);

    if (delErr) {
      return apiError("DB_ERROR", delErr.message, 500);
    }

    const revision = await bumpTripRevision(
      tripId,
      auth.member.id,
      "settlement_unpaid",
      `${auth.member.name} unmarked a settlement payment`,
      { payment_id: paymentId }
    );

    return apiOk({ deleted_id: paymentId, revision });
  } catch (err) {
    if (err instanceof MissingSupabaseConfigError) {
      return apiError("CONFIG_MISSING", err.message, 503);
    }
    return apiError(
      "INTERNAL_ERROR",
      err instanceof Error ? err.message : "Failed to unmark payment",
      500
    );
  }
}
