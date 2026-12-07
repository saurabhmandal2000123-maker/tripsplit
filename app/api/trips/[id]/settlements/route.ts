import { apiError, apiOk, fromZodError } from "@/lib/api-response";
import { authenticateTripMember } from "@/lib/auth";
import { bumpTripRevision } from "@/lib/db/trips";
import { formatMinor } from "@/lib/money";
import { getSupabaseAdmin, MissingSupabaseConfigError } from "@/lib/supabase/server";
import { settlementPaymentSchema } from "@/lib/validators";
import type { Member, SettlementPayment } from "@/lib/types";

type RouteContext = { params: Promise<{ id: string }> };

export async function POST(req: Request, context: RouteContext) {
  const { id: tripId } = await context.params;

  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return apiError("INVALID_JSON", "Request body must be valid JSON", 400);
  }

  const parsed = settlementPaymentSchema.safeParse(body);
  if (!parsed.success) {
    return fromZodError(parsed.error);
  }

  const { from_member, to_member, amount_minor } = parsed.data;
  if (from_member === to_member) {
    return apiError("VALIDATION_ERROR", "Payer and receiver cannot be the same person", 400);
  }

  try {
    const auth = await authenticateTripMember(req, tripId);
    if (!auth.ok) return auth.response;

    const supabase = getSupabaseAdmin();
    const { data: members } = await supabase
      .from("members")
      .select("id, name")
      .eq("trip_id", tripId)
      .in("id", [from_member, to_member])
      .returns<Array<Pick<Member, "id" | "name">>>();

    const fromM = members?.find((m) => m.id === from_member);
    const toM = members?.find((m) => m.id === to_member);
    if (!fromM || !toM) {
      return apiError(
        "MEMBER_NOT_FOUND",
        "Both members must belong to this trip",
        404
      );
    }

    const { data: payment, error: insErr } = await supabase
      .from("settlement_payments")
      .insert({
        trip_id: tripId,
        from_member,
        to_member,
        amount_minor,
      })
      .select("*")
      .single<SettlementPayment>();

    if (insErr || !payment) {
      return apiError(
        "DB_ERROR",
        insErr?.message ?? "Failed to record settlement payment",
        500
      );
    }

    const revision = await bumpTripRevision(
      tripId,
      auth.member.id,
      "settlement_paid",
      `${auth.member.name} marked ${fromM.name} → ${toM.name} (${formatMinor(
        amount_minor,
        auth.trip.base_currency
      )}) as paid`,
      { payment_id: payment.id, from_member, to_member, amount_minor }
    );

    return apiOk(
      {
        payment: { ...payment, amount_minor: Number(payment.amount_minor) },
        revision,
      },
      201
    );
  } catch (err) {
    if (err instanceof MissingSupabaseConfigError) {
      return apiError("CONFIG_MISSING", err.message, 503);
    }
    return apiError(
      "INTERNAL_ERROR",
      err instanceof Error ? err.message : "Failed to mark payment",
      500
    );
  }
}
