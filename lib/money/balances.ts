import type { Expense, Member } from "@/lib/types";
import { isExpenseCountedInBalances } from "@/lib/money/eligibility";

export interface MemberBalance {
  member_id: string;
  paid_minor: number;
  consumed_minor: number;
  net_minor: number; // positive = owed to member, negative = member owes
}

export interface BalanceSummary {
  total_minor: number;
  by_member: Record<string, MemberBalance>;
  balances: MemberBalance[];
}

export function computeBalances(
  members: Array<Pick<Member, "id">>,
  expenses: Array<
    Pick<
      Expense,
      "id" | "amount_minor" | "payer_id" | "deleted_at" | "is_fixed_cost" | "expense_date" | "shares"
    >
  >,
  todayDate: string,
  options: { includeAllNonDeleted?: boolean } = {}
): BalanceSummary {
  const byMember: Record<string, MemberBalance> = {};
  for (const m of members) {
    byMember[m.id] = {
      member_id: m.id,
      paid_minor: 0,
      consumed_minor: 0,
      net_minor: 0,
    };
  }

  let totalMinor = 0;

  for (const expense of expenses) {
    if (expense.deleted_at !== null) continue;
    if (
      !options.includeAllNonDeleted &&
      !isExpenseCountedInBalances(expense, todayDate)
    ) {
      continue;
    }

    if (!Number.isSafeInteger(expense.amount_minor) || expense.amount_minor <= 0) {
      throw new Error(`Invalid expense amount on ${expense.id}`);
    }

    const sharesSum = expense.shares.reduce((s, sh) => s + sh.share_minor, 0);
    if (sharesSum !== expense.amount_minor) {
      throw new Error(
        `Expense ${expense.id} shares sum (${sharesSum}) does not equal amount (${expense.amount_minor})`
      );
    }

    totalMinor += expense.amount_minor;

    if (!byMember[expense.payer_id]) {
      byMember[expense.payer_id] = {
        member_id: expense.payer_id,
        paid_minor: 0,
        consumed_minor: 0,
        net_minor: 0,
      };
    }
    byMember[expense.payer_id]!.paid_minor += expense.amount_minor;

    for (const share of expense.shares) {
      if (!byMember[share.member_id]) {
        byMember[share.member_id] = {
          member_id: share.member_id,
          paid_minor: 0,
          consumed_minor: 0,
          net_minor: 0,
        };
      }
      byMember[share.member_id]!.consumed_minor += share.share_minor;
    }
  }

  let netSum = 0;
  const balances: MemberBalance[] = [];

  for (const m of members) {
    const entry = byMember[m.id]!;
    entry.net_minor = entry.paid_minor - entry.consumed_minor;
    netSum += entry.net_minor;
    balances.push(entry);
  }

  // Include any orphaned member IDs if present
  for (const [id, entry] of Object.entries(byMember)) {
    if (!members.some((m) => m.id === id)) {
      entry.net_minor = entry.paid_minor - entry.consumed_minor;
      netSum += entry.net_minor;
      balances.push(entry);
    }
  }

  if (netSum !== 0) {
    throw new Error(`Balance invariant failed: sum of nets is ${netSum}, expected 0`);
  }

  return {
    total_minor: totalMinor,
    by_member: byMember,
    balances,
  };
}
