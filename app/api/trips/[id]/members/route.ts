import { apiError, apiOk, fromZodError } from "@/lib/api-response";
import {
  assertActiveTrip,
  assertAdmin,
  authenticateTripMember,
  generateSecretToken,
  hashToken,
  pickMemberColor,
} from "@/lib/auth";
import { bumpTripRevision, SAFE_MEMBER_COLUMNS } from "@/lib/db/trips";
import { getSupabaseAdmin, MissingSupabaseConfigError } from "@/lib/supabase/server";
import { createMemberByAdminSchema } from "@/lib/validators";
import type { Member } from "@/lib/types";

type RouteContext = { params: Promise<{ id: string }> };

export async function POST(req: Request, context: RouteContext) {
  const { id: tripId } = await context.params;

  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return apiError("INVALID_JSON", "Request body must be valid JSON", 400);
  }

  const parsed = createMemberByAdminSchema.safeParse(body);
  if (!parsed.success) {
    return fromZodError(parsed.error);
  }

  try {
    const auth = await authenticateTripMember(req, tripId);
    if (!auth.ok) return auth.response;

    const adminErr = assertAdmin(auth.member);
    if (adminErr) return adminErr;

    const tripErr = assertActiveTrip(auth.trip);
    if (tripErr) return tripErr;

    const supabase = getSupabaseAdmin();
    const { count } = await supabase
      .from("members")
      .select("id", { count: "exact", head: true })
      .eq("trip_id", tripId);

    const tokenHash = hashToken(generateSecretToken());
    const { data: member, error: insertErr } = await supabase
      .from("members")
      .insert({
        trip_id: tripId,
        name: parsed.data.name,
        role: parsed.data.role,
        token_hash: tokenHash,
        joined_at: parsed.data.joined_at ?? new Date().toISOString(),
        upi_id: parsed.data.upi_id ?? null,
        color: pickMemberColor(count ?? 1),
      })
      .select(SAFE_MEMBER_COLUMNS)
      .single<Member>();

    if (insertErr || !member) {
      return apiError(
        "DB_ERROR",
        insertErr?.message ?? "Failed to add member",
        500
      );
    }

    const revision = await bumpTripRevision(
      tripId,
      auth.member.id,
      "member_added",
      `${auth.member.name} added ${member.name} to the trip`,
      { member_id: member.id, name: member.name }
    );

    return apiOk({ member, revision }, 201);
  } catch (err) {
    if (err instanceof MissingSupabaseConfigError) {
      return apiError("CONFIG_MISSING", err.message, 503);
    }
    return apiError(
      "INTERNAL_ERROR",
      err instanceof Error ? err.message : "Failed to add member",
      500
    );
  }
}
