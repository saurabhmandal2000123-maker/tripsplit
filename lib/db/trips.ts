import { getSupabaseAdmin } from "@/lib/supabase/server";
import type {
  ActivityLog,
  Expense,
  ExpenseShare,
  Member,
  SettlementPayment,
  Stop,
  Trip,
  TripSnapshot,
} from "@/lib/types";

export const SAFE_MEMBER_COLUMNS =
  "id, trip_id, name, role, joined_at, left_at, upi_id, color, created_at";

export async function getTripSnapshot(
  tripId: string,
  me: Member | null
): Promise<TripSnapshot | null> {
  const supabase = getSupabaseAdmin();

  const [
    tripRes,
    membersRes,
    stopsRes,
    expensesRes,
    paymentsRes,
    activityRes,
  ] = await Promise.all([
    supabase.from("trips").select("*").eq("id", tripId).maybeSingle<Trip>(),
    supabase
      .from("members")
      .select(SAFE_MEMBER_COLUMNS)
      .eq("trip_id", tripId)
      .order("joined_at", { ascending: true })
      .order("created_at", { ascending: true })
      .returns<Member[]>(),
    supabase
      .from("stops")
      .select("*")
      .eq("trip_id", tripId)
      .order("position", { ascending: true })
      .order("id", { ascending: true })
      .returns<Stop[]>(),
    supabase
      .from("expenses")
      .select("*")
      .eq("trip_id", tripId)
      .is("deleted_at", null)
      .order("expense_date", { ascending: false })
      .order("created_at", { ascending: false })
      .returns<Omit<Expense, "shares">[]>(),
    supabase
      .from("settlement_payments")
      .select("*")
      .eq("trip_id", tripId)
      .order("marked_paid_at", { ascending: true })
      .returns<SettlementPayment[]>(),
    supabase
      .from("activity_log")
      .select("*")
      .eq("trip_id", tripId)
      .order("created_at", { ascending: false })
      .limit(60)
      .returns<ActivityLog[]>(),
  ]);

  if (tripRes.error) throw new Error(tripRes.error.message);
  if (!tripRes.data) return null;

  if (membersRes.error) throw new Error(membersRes.error.message);
  if (stopsRes.error) throw new Error(stopsRes.error.message);
  if (expensesRes.error) throw new Error(expensesRes.error.message);
  if (paymentsRes.error) throw new Error(paymentsRes.error.message);
  if (activityRes.error) throw new Error(activityRes.error.message);

  const expenseIds = (expensesRes.data ?? []).map((e) => e.id);
  const sharesByExpense = new Map<string, ExpenseShare[]>();

  if (expenseIds.length > 0) {
    const sharesRes = await supabase
      .from("expense_shares")
      .select("*")
      .in("expense_id", expenseIds)
      .returns<ExpenseShare[]>();

    if (sharesRes.error) throw new Error(sharesRes.error.message);

    for (const share of sharesRes.data ?? []) {
      const list = sharesByExpense.get(share.expense_id) ?? [];
      list.push(share);
      sharesByExpense.set(share.expense_id, list);
    }
  }

  const expenses: Expense[] = (expensesRes.data ?? []).map((e) => ({
    ...e,
    amount_minor: Number(e.amount_minor),
    shares: (sharesByExpense.get(e.id) ?? []).map((s) => ({
      ...s,
      share_minor: Number(s.share_minor),
    })),
  }));

  const sortedStops = [...(stopsRes.data ?? [])].sort((a, b) => {
    const rank = (k: Stop["kind"]) =>
      k === "origin" ? 0 : k === "stop" ? 1 : 2;
    const rk = rank(a.kind) - rank(b.kind);
    if (rk !== 0) return rk;
    return a.position - b.position;
  });

  return {
    trip: {
      ...tripRes.data,
      revision: Number(tripRes.data.revision),
      budget_minor:
        tripRes.data.budget_minor !== null
          ? Number(tripRes.data.budget_minor)
          : null,
    },
    me,
    members: membersRes.data ?? [],
    stops: sortedStops,
    expenses,
    settlement_payments: (paymentsRes.data ?? []).map((p) => ({
      ...p,
      amount_minor: Number(p.amount_minor),
    })),
    activity_log: activityRes.data ?? [],
  };
}

export async function bumpTripRevision(
  tripId: string,
  actorId: string | null,
  action: string,
  summary: string,
  payload: Record<string, unknown> = {}
): Promise<number> {
  const supabase = getSupabaseAdmin();

  const { data: trip, error: readErr } = await supabase
    .from("trips")
    .select("revision")
    .eq("id", tripId)
    .single<{ revision: number }>();

  if (readErr) throw new Error(readErr.message);

  const nextRevision = Number(trip.revision) + 1;

  const { error: updateErr } = await supabase
    .from("trips")
    .update({ revision: nextRevision })
    .eq("id", tripId);

  if (updateErr) throw new Error(updateErr.message);

  const { error: logErr } = await supabase.from("activity_log").insert({
    trip_id: tripId,
    member_id: actorId,
    action,
    summary,
    payload,
  });

  if (logErr) throw new Error(logErr.message);

  return nextRevision;
}
