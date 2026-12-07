import {
  computeEqualSplit,
  validateExactSplit,
  validateParticipantsEligibility,
} from "@/lib/money";
import type { Member, Trip } from "@/lib/types";
import type { z } from "zod";
import type { saveExpenseSchema } from "@/lib/validators";

export type SaveExpenseInput = z.infer<typeof saveExpenseSchema>;

export interface BuiltShare {
  member_id: string;
  share_minor: number;
  admin_override: boolean;
}

export type BuildExpenseResult =
  | { ok: true; shares: BuiltShare[] }
  | { ok: false; code: string; message: string; status: number; details?: unknown };

export function validateAndBuildExpenseShares(
  expenseId: string,
  input: SaveExpenseInput,
  trip: Pick<Trip, "base_currency" | "timezone">,
  members: Array<Pick<Member, "id" | "name" | "joined_at" | "left_at">>,
  actor: Pick<Member, "id" | "role">
): BuildExpenseResult {
  const membersById = new Map(members.map((m) => [m.id, m]));

  if (!membersById.has(input.payer_id)) {
    return {
      ok: false,
      code: "PAYER_NOT_FOUND",
      message: "Selected payer does not belong to this trip",
      status: 400,
    };
  }

  const eligibility = validateParticipantsEligibility(
    input.participants,
    membersById,
    input.expense_date,
    trip.timezone,
    actor.role
  );

  if (!eligibility.ok) {
    return {
      ok: false,
      code: eligibility.code,
      message: eligibility.message,
      status: eligibility.code === "ADMIN_REQUIRED" ? 403 : 400,
      details: { ineligible_member_ids: eligibility.ineligibleMemberIds },
    };
  }

  const overrideMap = new Map(
    eligibility.normalized.map((p) => [p.member_id, p.admin_override])
  );

  if (input.split_type === "equal") {
    try {
      const equalShares = computeEqualSplit(
        expenseId,
        input.amount_minor,
        eligibility.normalized.map((p) => p.member_id)
      );
      return {
        ok: true,
        shares: equalShares.map((s) => ({
          member_id: s.member_id,
          share_minor: s.share_minor,
          admin_override: overrideMap.get(s.member_id) ?? false,
        })),
      };
    } catch (err) {
      return {
        ok: false,
        code: "SPLIT_ERROR",
        message: err instanceof Error ? err.message : "Invalid equal split",
        status: 400,
      };
    }
  }

  // Exact split
  const exactEntries = eligibility.normalized.map((p) => ({
    member_id: p.member_id,
    share_minor: p.share_minor ?? -1,
  }));

  const exactRes = validateExactSplit(
    input.amount_minor,
    exactEntries,
    trip.base_currency
  );

  if (!exactRes.ok) {
    return {
      ok: false,
      code: "EXACT_SPLIT_MISMATCH",
      message: exactRes.message,
      status: 400,
      details: { diff_minor: exactRes.diffMinor },
    };
  }

  return {
    ok: true,
    shares: exactRes.shares.map((s) => ({
      member_id: s.member_id,
      share_minor: s.share_minor,
      admin_override: overrideMap.get(s.member_id) ?? false,
    })),
  };
}
