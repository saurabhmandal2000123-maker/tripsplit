import { addDays, differenceInCalendarDays, format, parseISO } from "date-fns";
import type {
  Expense,
  ExpenseCategory,
  Member,
  SettlementPayment,
  Trip,
} from "@/lib/types";
import { computeBalances, type MemberBalance } from "@/lib/money/balances";
import { isExpenseCountedInBalances } from "@/lib/money/eligibility";
import {
  computeMinimalSettlement,
  computeRemainingSettlement,
  type Transfer,
} from "@/lib/money/settlement";

export interface CategoryBreakdownItem {
  category: ExpenseCategory;
  amount_minor: number;
  count: number;
  percentage: number;
}

export interface DaySpendingItem {
  date: string;
  label: string;
  amount_minor: number;
  fixed_minor: number;
  variable_minor: number;
}

export interface TripAnalysis {
  total_minor: number;
  expense_count: number;
  days_count: number;
  active_members_count: number;
  cost_per_day_minor: number;
  cost_per_person_minor: number;
  cost_per_person_per_day_minor: number;
  balances: MemberBalance[];
  by_category: CategoryBreakdownItem[];
  by_day: DaySpendingItem[];
  settlement: Transfer[];
  remaining_settlement: Transfer[];
  paid_settlement_minor: number;
}

const ALL_CATEGORIES: ExpenseCategory[] = [
  "stay",
  "food",
  "transport",
  "activities",
  "shopping",
  "other",
];

function enumerateDays(startDate: string, endDate: string): string[] {
  const start = parseISO(startDate);
  const end = parseISO(endDate);
  const diff = differenceInCalendarDays(end, start);
  const count = Math.max(0, Math.min(diff, 365));
  const days: string[] = [];
  for (let i = 0; i <= count; i += 1) {
    days.push(format(addDays(start, i), "yyyy-MM-dd"));
  }
  return days;
}

export function computeTripAnalysis(
  trip: Pick<Trip, "start_date" | "end_date" | "status">,
  members: Array<Pick<Member, "id">>,
  expenses: Expense[],
  payments: SettlementPayment[],
  todayDate: string
): TripAnalysis {
  const includeAllNonDeleted = trip.status === "closed";

  const countedExpenses = expenses.filter((e) => {
    if (e.deleted_at !== null) return false;
    return includeAllNonDeleted || isExpenseCountedInBalances(e, todayDate);
  });

  const balanceSummary = computeBalances(members, countedExpenses, todayDate, {
    includeAllNonDeleted: true,
  });

  const nets: Record<string, number> = {};
  for (const b of balanceSummary.balances) {
    nets[b.member_id] = b.net_minor;
  }

  const settlement = computeMinimalSettlement(nets);
  const remaining_settlement = computeRemainingSettlement(nets, payments);
  const paid_settlement_minor = payments.reduce(
    (sum, p) => sum + p.amount_minor,
    0
  );

  // Category breakdown
  const catTotals = new Map<ExpenseCategory, { amount: number; count: number }>();
  for (const cat of ALL_CATEGORIES) {
    catTotals.set(cat, { amount: 0, count: 0 });
  }
  for (const exp of countedExpenses) {
    const entry = catTotals.get(exp.category) ?? { amount: 0, count: 0 };
    entry.amount += exp.amount_minor;
    entry.count += 1;
    catTotals.set(exp.category, entry);
  }

  const by_category: CategoryBreakdownItem[] = ALL_CATEGORIES.map((cat) => {
    const entry = catTotals.get(cat)!;
    const pct =
      balanceSummary.total_minor > 0
        ? Math.round((entry.amount / balanceSummary.total_minor) * 1000) / 10
        : 0;
    return {
      category: cat,
      amount_minor: entry.amount,
      count: entry.count,
      percentage: pct,
    };
  });

  // Day-wise spending (zero-filled from start_date to end_date, plus any extra dates)
  const dayMap = new Map<
    string,
    { amount_minor: number; fixed_minor: number; variable_minor: number }
  >();
  for (const d of enumerateDays(trip.start_date, trip.end_date)) {
    dayMap.set(d, { amount_minor: 0, fixed_minor: 0, variable_minor: 0 });
  }
  for (const exp of countedExpenses) {
    const existing = dayMap.get(exp.expense_date) ?? {
      amount_minor: 0,
      fixed_minor: 0,
      variable_minor: 0,
    };
    existing.amount_minor += exp.amount_minor;
    if (exp.is_fixed_cost) {
      existing.fixed_minor += exp.amount_minor;
    } else {
      existing.variable_minor += exp.amount_minor;
    }
    dayMap.set(exp.expense_date, existing);
  }

  const by_day: DaySpendingItem[] = Array.from(dayMap.entries())
    .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))
    .map(([date, totals]) => ({
      date,
      label: format(parseISO(date), "MMM d"),
      ...totals,
    }));

  const days_count = Math.max(
    1,
    differenceInCalendarDays(parseISO(trip.end_date), parseISO(trip.start_date)) + 1
  );
  const active_members_count = Math.max(1, members.length);
  const cost_per_day_minor = Math.round(balanceSummary.total_minor / days_count);
  const cost_per_person_minor = Math.round(
    balanceSummary.total_minor / active_members_count
  );
  const cost_per_person_per_day_minor = Math.round(
    balanceSummary.total_minor / (days_count * active_members_count)
  );

  return {
    total_minor: balanceSummary.total_minor,
    expense_count: countedExpenses.length,
    days_count,
    active_members_count,
    cost_per_day_minor,
    cost_per_person_minor,
    cost_per_person_per_day_minor,
    balances: balanceSummary.balances,
    by_category,
    by_day,
    settlement,
    remaining_settlement,
    paid_settlement_minor,
  };
}
