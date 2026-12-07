import { apiError, apiOk, fromZodError } from "@/lib/api-response";
import {
  assertActiveTrip,
  assertAdmin,
  authenticateTripMember,
} from "@/lib/auth";
import { bumpTripRevision, SAFE_MEMBER_COLUMNS } from "@/lib/db/trips";
import { getSupabaseAdmin, MissingSupabaseConfigError } from "@/lib/supabase/server";
import { updateMemberSchema } from "@/lib/validators";
import type { Member } from "@/lib/types";

type RouteContext = { params: Promise<{ id: string; memberId: string }> };

export async function PATCH(req: Request, context: RouteContext) {
  const { id: tripId, memberId } = await context.params;

  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return apiError("INVALID_JSON", "Request body must be valid JSON", 400);
  }

  const parsed = updateMemberSchema.safeParse(body);
  if (!parsed.success) {
    return fromZodError(parsed.error);
  }

  try {
    const auth = await authenticateTripMember(req, tripId);
    if (!auth.ok) return auth.response;

    const tripErr = assertActiveTrip(auth.trip);
    if (tripErr) return tripErr;

    const input = parsed.data;
    const isAdmin = auth.member.role === "admin";
    const isSelf = auth.member.id === memberId;

    if (!isAdmin && !isSelf) {
      return apiError(
        "FORBIDDEN",
        "Only a trip admin can modify other members",
        403
      );
    }

    // Non-admins can only update own name/upi_id or mark themselves as left (not rejoin or backdate)
    if (!isAdmin) {
      if (
        input.role !== undefined ||
        input.joined_at !== undefined ||
        input.rejoin === true
      ) {
        return apiError(
          "FORBIDDEN",
          "Only a trip admin can change roles, backdate join dates, or rejoin a left member",
          403
        );
      }
      if (input.left_at === null) {
        return apiError(
          "FORBIDDEN",
          "Only a trip admin can clear a leave date",
          403
        );
      }
    }

    const supabase = getSupabaseAdmin();
    const { data: target, error: targetErr } = await supabase
      .from("members")
      .select(SAFE_MEMBER_COLUMNS)
      .eq("id", memberId)
      .eq("trip_id", tripId)
      .maybeSingle<Member>();

    if (targetErr) return apiError("DB_ERROR", targetErr.message, 500);
    if (!target) {
      return apiError("MEMBER_NOT_FOUND", "Member not found", 404);
    }

    // Ensure at least one admin remains
    if (input.role === "member" && target.role === "admin") {
      const { count } = await supabase
        .from("members")
        .select("id", { count: "exact", head: true })
        .eq("trip_id", tripId)
        .eq("role", "admin");

      if ((count ?? 0) <= 1) {
        return apiError(
          "LAST_ADMIN",
          "Trip must have at least one admin",
          409
        );
      }
    }

    const updateFields: Record<string, unknown> = {};
    if (input.name !== undefined) updateFields.name = input.name;
    if (input.upi_id !== undefined) updateFields.upi_id = input.upi_id;
    if (input.role !== undefined) updateFields.role = input.role;
    if (input.joined_at !== undefined) updateFields.joined_at = input.joined_at;
    if (input.rejoin) {
      updateFields.left_at = null;
    } else if (input.left_at !== undefined) {
      updateFields.left_at = input.left_at;
    }

    const { data: updated, error: updErr } = await supabase
      .from("members")
      .update(updateFields)
      .eq("id", memberId)
      .eq("trip_id", tripId)
      .select(SAFE_MEMBER_COLUMNS)
      .single<Member>();

    if (updErr || !updated) {
      return apiError(
        "DB_ERROR",
        updErr?.message ?? "Failed to update member",
        500
      );
    }

    let summary = `${auth.member.name} updated ${updated.name}'s profile`;
    if (input.rejoin) {
      summary = `${auth.member.name} marked ${updated.name} as rejoined`;
    } else if (input.left_at) {
      summary = `${updated.name} marked as left`;
    } else if (input.role && input.role !== target.role) {
      summary = `${auth.member.name} changed ${updated.name}'s role to ${input.role}`;
    } else if (input.joined_at) {
      summary = `${auth.member.name} updated ${updated.name}'s join date`;
    }

    const revision = await bumpTripRevision(
      tripId,
      auth.member.id,
      "member_updated",
      summary,
      { member_id: memberId, updates: updateFields }
    );

    return apiOk({ member: updated, revision });
  } catch (err) {
    if (err instanceof MissingSupabaseConfigError) {
      return apiError("CONFIG_MISSING", err.message, 503);
    }
    return apiError(
      "INTERNAL_ERROR",
      err instanceof Error ? err.message : "Failed to update member",
      500
    );
  }
}

export async function DELETE(req: Request, context: RouteContext) {
  const { id: tripId, memberId } = await context.params;
  try {
    const auth = await authenticateTripMember(req, tripId);
    if (!auth.ok) return auth.response;

    const adminErr = assertAdmin(auth.member);
    if (adminErr) return adminErr;

    const tripErr = assertActiveTrip(auth.trip);
    if (tripErr) return tripErr;

    if (memberId === auth.member.id) {
      return apiError(
        "CANNOT_REMOVE_SELF",
        "Admins cannot remove themselves. Transfer admin first or leave instead.",
        409
      );
    }

    const supabase = getSupabaseAdmin();
    const { data: target } = await supabase
      .from("members")
      .select(SAFE_MEMBER_COLUMNS)
      .eq("id", memberId)
      .eq("trip_id", tripId)
      .maybeSingle<Member>();

    if (!target) {
      return apiError("MEMBER_NOT_FOUND", "Member not found", 404);
    }

    const [{ count: payerCount }, { count: shareCount }] = await Promise.all([
      supabase
        .from("expenses")
        .select("id", { count: "exact", head: true })
        .eq("trip_id", tripId)
        .eq("payer_id", memberId)
        .is("deleted_at", null),
      supabase
        .from("expense_shares")
        .select("expense_id", { count: "exact", head: true })
        .eq("member_id", memberId),
    ]);

    if ((payerCount ?? 0) > 0 || (shareCount ?? 0) > 0) {
      return apiError(
        "MEMBER_HAS_EXPENSES",
        `${target.name} is linked to existing expenses. Mark them as left instead of deleting.`,
        409
      );
    }

    const { error: delErr } = await supabase
      .from("members")
      .delete()
      .eq("id", memberId)
      .eq("trip_id", tripId);

    if (delErr) {
      return apiError("DB_ERROR", delErr.message, 500);
    }

    const revision = await bumpTripRevision(
      tripId,
      auth.member.id,
      "member_removed",
      `${auth.member.name} removed ${target.name} from the trip`,
      { member_id: memberId }
    );

    return apiOk({ removed_id: memberId, revision });
  } catch (err) {
    if (err instanceof MissingSupabaseConfigError) {
      return apiError("CONFIG_MISSING", err.message, 503);
    }
    return apiError(
      "INTERNAL_ERROR",
      err instanceof Error ? err.message : "Failed to remove member",
      500
    );
  }
}
