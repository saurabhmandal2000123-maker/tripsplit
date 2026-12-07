import { formatInTimeZone } from "date-fns-tz";
import type { Expense, Member, MemberRole } from "@/lib/types";

export function toTripDate(isoTimestamp: string, timezone: string): string {
  return formatInTimeZone(new Date(isoTimestamp), timezone, "yyyy-MM-dd");
}

export function getTodayTripDate(timezone: string, now = new Date()): string {
  return formatInTimeZone(now, timezone, "yyyy-MM-dd");
}

/**
 * Day-granularity eligibility in the trip's timezone:
 * A member is eligible iff date(joined_at) <= expenseDate AND
 * (left_at is null OR expenseDate <= date(left_at)).
 */
export function isMemberEligibleForDate(
  member: Pick<Member, "joined_at" | "left_at">,
  expenseDate: string,
  timezone: string
): boolean {
  const joinDate = toTripDate(member.joined_at, timezone);
  if (expenseDate < joinDate) {
    return false;
  }
  if (member.left_at !== null) {
    const leaveDate = toTripDate(member.left_at, timezone);
    if (expenseDate > leaveDate) {
      return false;
    }
  }
  return true;
}

export function getIneligibilityReason(
  member: Pick<Member, "joined_at" | "left_at">,
  expenseDate: string,
  timezone: string
): string | null {
  const joinDate = toTripDate(member.joined_at, timezone);
  if (expenseDate < joinDate) {
    return `Joined on ${joinDate} (after ${expenseDate})`;
  }
  if (member.left_at !== null) {
    const leaveDate = toTripDate(member.left_at, timezone);
    if (expenseDate > leaveDate) {
      return `Left on ${leaveDate} (before ${expenseDate})`;
    }
  }
  return null;
}

export interface ParticipantInput {
  member_id: string;
  share_minor?: number;
  admin_override?: boolean;
}

export type EligibilityValidationResult =
  | {
      ok: true;
      normalized: Array<{
        member_id: string;
        share_minor?: number;
        admin_override: boolean;
      }>;
    }
  | {
      ok: false;
      code: "MEMBER_NOT_FOUND" | "INELIGIBLE_PARTICIPANT" | "ADMIN_REQUIRED";
      ineligibleMemberIds: string[];
      message: string;
    };

export function validateParticipantsEligibility(
  participants: ParticipantInput[],
  membersById: Map<string, Pick<Member, "id" | "name" | "joined_at" | "left_at">>,
  expenseDate: string,
  timezone: string,
  actorRole: MemberRole
): EligibilityValidationResult {
  const normalized: Array<{
    member_id: string;
    share_minor?: number;
    admin_override: boolean;
  }> = [];
  const ineligibleNames: string[] = [];
  const ineligibleIds: string[] = [];
  let nonAdminOverrideAttempt = false;

  for (const p of participants) {
    const member = membersById.get(p.member_id);
    if (!member) {
      return {
        ok: false,
        code: "MEMBER_NOT_FOUND",
        ineligibleMemberIds: [p.member_id],
        message: `Member ${p.member_id} does not belong to this trip`,
      };
    }

    const eligible = isMemberEligibleForDate(member, expenseDate, timezone);
    if (eligible) {
      normalized.push({
        member_id: p.member_id,
        share_minor: p.share_minor,
        admin_override: false,
      });
    } else if (actorRole === "admin" && p.admin_override === true) {
      normalized.push({
        member_id: p.member_id,
        share_minor: p.share_minor,
        admin_override: true,
      });
    } else {
      if (p.admin_override === true && actorRole !== "admin") {
        nonAdminOverrideAttempt = true;
      }
      ineligibleIds.push(member.id);
      ineligibleNames.push(member.name);
    }
  }

  if (ineligibleIds.length > 0) {
    if (nonAdminOverrideAttempt) {
      return {
        ok: false,
        code: "ADMIN_REQUIRED",
        ineligibleMemberIds: ineligibleIds,
        message: `Only a trip admin can override eligibility for ${ineligibleNames.join(", ")}`,
      };
    }
    return {
      ok: false,
      code: "INELIGIBLE_PARTICIPANT",
      ineligibleMemberIds: ineligibleIds,
      message: `${ineligibleNames.join(", ")} not eligible on ${expenseDate} due to join/leave dates`,
    };
  }

  return { ok: true, normalized };
}

/**
 * Balances include all non-deleted expenses whose expense_date <= todayDate
 * (in the trip's timezone) OR that are marked as fixed/pre-booked costs.
 */
export function isExpenseCountedInBalances(
  expense: Pick<Expense, "deleted_at" | "is_fixed_cost" | "expense_date">,
  todayDate: string
): boolean {
  if (expense.deleted_at !== null) return false;
  return expense.is_fixed_cost || expense.expense_date <= todayDate;
}
