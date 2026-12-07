import { apiError, apiOk } from "@/lib/api-response";
import {
  assertActiveMember,
  assertActiveTrip,
  authenticateTripMember,
} from "@/lib/auth";
import { getSupabaseAdmin, MissingSupabaseConfigError } from "@/lib/supabase/server";
import type { Expense } from "@/lib/types";

type RouteContext = { params: Promise<{ id: string; expenseId: string }> };

export async function POST(req: Request, context: RouteContext) {
  const { id: tripId, expenseId } = await context.params;
  let expectedVersion: number | null = null;
  try {
    const body = (await req.json()) as { expected_version?: number };
    if (typeof body?.expected_version === "number") {
      expectedVersion = body.expected_version;
    }
  } catch {
    // optional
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
    const { data: rpcData, error: rpcErr } = await supabase.rpc(
      "delete_expense",
      {
        p_trip_id: tripId,
        p_expense_id: expenseId,
        p_actor_id: auth.member.id,
        p_expected_version: expectedVersion,
        p_restore: true,
      }
    );

    if (rpcErr) {
      if (rpcErr.message.includes("CONFLICT:version_mismatch")) {
        return apiError("CONFLICT", "Expense state changed concurrently.", 409);
      }
      return apiError("DB_ERROR", rpcErr.message, 500);
    }

    const result = rpcData as { expense: Expense; revision: number };
    return apiOk({
      restored_id: expenseId,
      version: result.expense.version,
      revision: Number(result.revision),
    });
  } catch (err) {
    if (err instanceof MissingSupabaseConfigError) {
      return apiError("CONFIG_MISSING", err.message, 503);
    }
    return apiError(
      "INTERNAL_ERROR",
      err instanceof Error ? err.message : "Failed to restore expense",
      500
    );
  }
}
