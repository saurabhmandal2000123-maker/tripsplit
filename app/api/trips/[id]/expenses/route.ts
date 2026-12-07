import crypto from "node:crypto";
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
import type { Expense, Member } from "@/lib/types";

type RouteContext = { params: Promise<{ id: string }> };

export async function POST(req: Request, context: RouteContext) {
  const { id: tripId } = await context.params;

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
    const { data: members, error: memErr } = await supabase
      .from("members")
      .select(SAFE_MEMBER_COLUMNS)
      .eq("trip_id", tripId)
      .returns<Member[]>();

    if (memErr || !members) {
      return apiError("DB_ERROR", memErr?.message ?? "Failed to load members", 500);
    }

    const expenseId = crypto.randomUUID();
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
          summary: `${auth.member.name} added "${parsed.data.title}"`,
          shares: built.shares,
        },
        p_expected_version: null,
      }
    );

    if (rpcErr) {
      return apiError("DB_ERROR", rpcErr.message, 500);
    }

    const result = rpcData as { expense: Omit<Expense, "shares">; revision: number };
    return apiOk(
      {
        expense: {
          ...result.expense,
          amount_minor: Number(result.expense.amount_minor),
          shares: built.shares.map((s) => ({ expense_id: expenseId, ...s })),
        },
        revision: Number(result.revision),
      },
      201
    );
  } catch (err) {
    if (err instanceof MissingSupabaseConfigError) {
      return apiError("CONFIG_MISSING", err.message, 503);
    }
    return apiError(
      "INTERNAL_ERROR",
      err instanceof Error ? err.message : "Failed to save expense",
      500
    );
  }
}
