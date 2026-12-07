import { apiError, apiOk, fromZodError } from "@/lib/api-response";
import {
  assertActiveMember,
  assertActiveTrip,
  authenticateTripMember,
} from "@/lib/auth";
import { SAFE_MEMBER_COLUMNS } from "@/lib/db/trips";
import { validateAndBuildExpenseShares } from "@/lib/expenses/validate-and-build";
import { getSupabaseAdmin, MissingSupabaseConfigError } from "@/lib/supabase/server";
import { saveExpenseSchema } from "@/lib/validators";
import type { Expense, ExpenseShare, Member } from "@/lib/types";

type RouteContext = { params: Promise<{ id: string; expenseId: string }> };

async function fetchLatestExpense(tripId: string, expenseId: string): Promise<Expense | null> {
  const supabase = getSupabaseAdmin();
  const { data: exp } = await supabase
    .from("expenses")
    .select("*")
    .eq("id", expenseId)
    .eq("trip_id", tripId)
    .maybeSingle<Omit<Expense, "shares">>();

  if (!exp) return null;

  const { data: shares } = await supabase
    .from("expense_shares")
    .select("*")
    .eq("expense_id", expenseId)
    .returns<ExpenseShare[]>();

  return {
    ...exp,
    amount_minor: Number(exp.amount_minor),
    shares: (shares ?? []).map((s) => ({
      ...s,
      share_minor: Number(s.share_minor),
    })),
  };
}

export async function PATCH(req: Request, context: RouteContext) {
  const { id: tripId, expenseId } = await context.params;

  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return apiError("INVALID_JSON", "Request body must be valid JSON", 400);
  }

  const parsed = saveExpenseSchema.safeParse(body);
  if (!parsed.success) {
    return fromZodError(parsed.error);
  }

  const expectedVersion = parsed.data.expected_version;
  if (!expectedVersion) {
    return apiError(
      "VALIDATION_ERROR",
      "expected_version is required when updating an expense",
      400
    );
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

    const existing = await fetchLatestExpense(tripId, expenseId);
    if (!existing || existing.deleted_at !== null) {
      return apiError("EXPENSE_NOT_FOUND", "Expense not found", 404);
    }

    if (
      auth.member.role !== "admin" &&
      existing.created_by !== auth.member.id &&
      existing.payer_id !== auth.member.id
    ) {
      return apiError(
        "FORBIDDEN",
        "You can only edit expenses you created or paid for (admins can edit any expense).",
        403
      );
    }

    const supabase = getSupabaseAdmin();
    const { data: members, error: memErr } = await supabase
      .from("members")
      .select(SAFE_MEMBER_COLUMNS)
      .eq("trip_id", tripId)
      .returns<Member[]>();

    if (memErr || !members) {
      return apiError("DB_ERROR", memErr?.message ?? "Failed to load members", 500);
    }

    const built = validateAndBuildExpenseShares(
      expenseId,
      parsed.data,
      auth.trip,
      members,
      auth.member
    );

    if (!built.ok) {
      return apiError(built.code, built.message, built.status, built.details);
    }

    const { data: rpcData, error: rpcErr } = await supabase.rpc(
      "save_expense",
      {
        p_payload: {
          id: expenseId,
          trip_id: tripId,
          actor_id: auth.member.id,
          title: parsed.data.title,
          amount_minor: parsed.data.amount_minor,
          category: parsed.data.category,
          expense_date: parsed.data.expense_date,
          payer_id: parsed.data.payer_id,
          split_type: parsed.data.split_type,
          is_fixed_cost: parsed.data.is_fixed_cost,
          notes: parsed.data.notes,
          receipt_url: parsed.data.receipt_url ?? null,
          summary: `${auth.member.name} updated "${parsed.data.title}"`,
          shares: built.shares,
        },
        p_expected_version: expectedVersion,
      }
    );

    if (rpcErr) {
      if (rpcErr.message.includes("CONFLICT:version_mismatch")) {
        const latest = await fetchLatestExpense(tripId, expenseId);
        return apiError(
          "CONFLICT",
          "Someone else changed this expense while you were editing.",
          409,
          { latest }
        );
      }
      return apiError("DB_ERROR", rpcErr.message, 500);
    }

    const result = rpcData as { expense: Omit<Expense, "shares">; revision: number };
    return apiOk({
      expense: {
        ...result.expense,
        amount_minor: Number(result.expense.amount_minor),
        shares: built.shares.map((s) => ({ expense_id: expenseId, ...s })),
      },
      revision: Number(result.revision),
    });
  } catch (err) {
    if (err instanceof MissingSupabaseConfigError) {
      return apiError("CONFIG_MISSING", err.message, 503);
    }
    return apiError(
      "INTERNAL_ERROR",
      err instanceof Error ? err.message : "Failed to update expense",
      500
    );
  }
}

export async function DELETE(req: Request, context: RouteContext) {
  const { id: tripId, expenseId } = await context.params;
  const { searchParams } = new URL(req.url);
  const versionParam = searchParams.get("version");
  let expectedVersion = versionParam ? Number(versionParam) : null;

  if (expectedVersion === null) {
    try {
      const body = (await req.json()) as { expected_version?: number };
      if (typeof body?.expected_version === "number") {
        expectedVersion = body.expected_version;
      }
    } catch {
      // Optional body
    }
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

    const existing = await fetchLatestExpense(tripId, expenseId);
    if (!existing) {
      return apiError("EXPENSE_NOT_FOUND", "Expense not found", 404);
    }

    if (
      auth.member.role !== "admin" &&
      existing.created_by !== auth.member.id &&
      existing.payer_id !== auth.member.id
    ) {
      return apiError(
        "FORBIDDEN",
        "You can only delete expenses you created or paid for (admins can delete any expense).",
        403
      );
    }

    const supabase = getSupabaseAdmin();
    const { data: rpcData, error: rpcErr } = await supabase.rpc(
      "delete_expense",
      {
        p_trip_id: tripId,
        p_expense_id: expenseId,
        p_actor_id: auth.member.id,
        p_expected_version: expectedVersion,
        p_restore: false,
      }
    );

    if (rpcErr) {
      if (rpcErr.message.includes("CONFLICT:version_mismatch")) {
        const latest = await fetchLatestExpense(tripId, expenseId);
        return apiError(
          "CONFLICT",
          "Expense changed concurrently before deletion.",
          409,
          { latest }
        );
      }
      return apiError("DB_ERROR", rpcErr.message, 500);
    }

    const result = rpcData as { expense: Expense; revision: number };
    return apiOk({
      deleted_id: expenseId,
      version: result.expense.version,
      revision: Number(result.revision),
    });
  } catch (err) {
    if (err instanceof MissingSupabaseConfigError) {
      return apiError("CONFIG_MISSING", err.message, 503);
    }
    return apiError(
      "INTERNAL_ERROR",
      err instanceof Error ? err.message : "Failed to delete expense",
      500
    );
  }
}
