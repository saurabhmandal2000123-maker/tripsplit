export type TripStatus = "active" | "closed";
export type MemberRole = "admin" | "member";
export type StopKind = "origin" | "stop" | "destination";
export type TravelMode = "car" | "bus" | "train" | "flight" | "bike" | "walk";
export type ExpenseCategory =
  | "stay"
  | "food"
  | "transport"
  | "activities"
  | "shopping"
  | "other";
export type SplitType = "equal" | "exact";

export interface Trip {
  id: string;
  name: string;
  origin_name: string;
  destination_name: string;
  start_date: string; // YYYY-MM-DD
  end_date: string; // YYYY-MM-DD
  base_currency: string;
  join_code: string;
  timezone: string;
  status: TripStatus;
  closed_at: string | null;
  revision: number;
  budget_minor: number | null;
  category_budgets: Record<string, number> | null;
  created_at: string;
}

export interface Member {
  id: string;
  trip_id: string;
  name: string;
  role: MemberRole;
  joined_at: string;
  left_at: string | null;
  upi_id: string | null;
  color: string;
  created_at: string;
}

export interface Stop {
  id: string;
  trip_id: string;
  kind: StopKind;
  name: string;
  lat: number | null;
  lng: number | null;
  position: number;
  arrival_at: string | null;
  departure_at: string | null;
  stay_minutes: number | null;
  notes: string;
  mode_to_next: TravelMode | null;
  version: number;
  updated_at: string;
  updated_by: string | null;
}

export interface ExpenseShare {
  expense_id: string;
  member_id: string;
  share_minor: number;
  admin_override: boolean;
}

export interface Expense {
  id: string;
  trip_id: string;
  title: string;
  amount_minor: number;
  category: ExpenseCategory;
  expense_date: string; // YYYY-MM-DD
  payer_id: string;
  split_type: SplitType;
  is_fixed_cost: boolean;
  notes: string;
  receipt_url: string | null;
  created_by: string;
  version: number;
  deleted_at: string | null;
  created_at: string;
  updated_at: string;
  shares: ExpenseShare[];
}

export interface SettlementPayment {
  id: string;
  trip_id: string;
  from_member: string;
  to_member: string;
  amount_minor: number;
  marked_paid_at: string;
}

export interface ActivityLog {
  id: string;
  trip_id: string;
  member_id: string | null;
  action: string;
  summary: string;
  payload: Record<string, unknown>;
  created_at: string;
}

export interface StopSuggestionContent {
  places: Array<{ name: string; description: string }>;
  local_food: Array<{ name: string; description: string }>;
  best_time: string;
  safety_tip: string;
}

export interface StopSuggestion {
  stop_id: string;
  content: StopSuggestionContent;
  created_at: string;
}

export interface TripSnapshot {
  trip: Trip;
  me: Member | null;
  members: Member[];
  stops: Stop[];
  expenses: Expense[];
  settlement_payments: SettlementPayment[];
  activity_log: ActivityLog[];
}

export interface ApiErrorPayload {
  error: {
    code: string;
    message: string;
    details?: unknown;
  };
}
