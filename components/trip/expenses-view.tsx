"use client";

import * as React from "react";
import { format, parseISO } from "date-fns";
import {
  ExternalLink,
  Pencil,
  Plus,
  Receipt,
  Search,
  Trash2,
} from "lucide-react";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { CategoryIcon } from "@/components/trip/category-icon";
import { EXPENSE_CATEGORIES, getCategoryMeta } from "@/lib/trip-ui-helpers";
import { formatMinor, getTodayTripDate } from "@/lib/money";
import { apiFetch, ApiClientError } from "@/lib/client/api";
import type { Expense, ExpenseCategory, Member, Trip } from "@/lib/types";
import { toast } from "sonner";

interface ExpensesViewProps {
  trip: Trip;
  members: Member[];
  me: Member;
  expenses: Expense[];
  onAddExpense: () => void;
  onEditExpense: (expense: Expense) => void;
  onMutated: () => void;
}

export function ExpensesView({
  trip,
  members,
  me,
  expenses,
  onAddExpense,
  onEditExpense,
  onMutated,
}: ExpensesViewProps) {
  const [search, setSearch] = React.useState("");
  const [categoryFilter, setCategoryFilter] = React.useState<
    ExpenseCategory | "all"
  >("all");
  const [personFilter, setPersonFilter] = React.useState<string>("all");
  const [deletingId, setDeletingId] = React.useState<string | null>(null);

  const todayInTz = React.useMemo(
    () => getTodayTripDate(trip.timezone),
    [trip.timezone]
  );
  const memberById = React.useMemo(
    () => new Map(members.map((m) => [m.id, m])),
    [members]
  );

  const canModify = (exp: Expense) => {
    if (trip.status === "closed") return false;
    if (me.role === "admin") return true;
    if (me.left_at !== null) return false;
    return exp.created_by === me.id || exp.payer_id === me.id;
  };

  const canAdd =
    trip.status === "active" && (me.role === "admin" || me.left_at === null);

  const filtered = React.useMemo(() => {
    const q = search.trim().toLowerCase();
    return expenses.filter((exp) => {
      if (categoryFilter !== "all" && exp.category !== categoryFilter) {
        return false;
      }
      if (
        personFilter !== "all" &&
        exp.payer_id !== personFilter &&
        !exp.shares.some((s) => s.member_id === personFilter)
      ) {
        return false;
      }
      if (
        q &&
        !exp.title.toLowerCase().includes(q) &&
        !(exp.notes ?? "").toLowerCase().includes(q)
      ) {
        return false;
      }
      return true;
    });
  }, [expenses, categoryFilter, personFilter, search]);

  const grouped = React.useMemo(() => {
    const map = new Map<string, Expense[]>();
    for (const exp of filtered) {
      const list = map.get(exp.expense_date) ?? [];
      list.push(exp);
      map.set(exp.expense_date, list);
    }
    return Array.from(map.entries()).sort(([a], [b]) =>
      a > b ? -1 : a < b ? 1 : 0
    );
  }, [filtered]);

  const handleDelete = async (exp: Expense) => {
    setDeletingId(exp.id);
    try {
      const res = await apiFetch<{
        deleted_id: string;
        version: number;
        revision: number;
      }>(`/api/trips/${trip.id}/expenses/${exp.id}?version=${exp.version}`, {
        method: "DELETE",
        tripId: trip.id,
      });

      onMutated();

      toast(`Deleted "${exp.title}"`, {
        duration: 10_000,
        action: {
          label: "Undo",
          onClick: async () => {
            try {
              await apiFetch(
                `/api/trips/${trip.id}/expenses/${exp.id}/restore`,
                {
                  method: "POST",
                  tripId: trip.id,
                  body: JSON.stringify({ expected_version: res.version }),
                }
              );
              toast.success(`Restored "${exp.title}"`);
              onMutated();
            } catch (undoErr) {
              toast.error(
                undoErr instanceof ApiClientError
                  ? undoErr.message
                  : "Could not undo delete"
              );
            }
          },
        },
      });
    } catch (err) {
      toast.error(
        err instanceof ApiClientError ? err.message : "Failed to delete expense"
      );
    } finally {
      setDeletingId(null);
    }
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h2 className="text-xl font-bold tracking-tight">Expenses</h2>
          <p className="text-sm text-muted-foreground">
            {expenses.length} expense{expenses.length === 1 ? "" : "s"} recorded
            in {trip.base_currency}
          </p>
        </div>
        {canAdd && (
          <Button
            type="button"
            onClick={onAddExpense}
            className="min-h-11 rounded-xl bg-accent text-accent-foreground hover:bg-accent/90 font-semibold"
          >
            <Plus className="size-4 mr-1.5" />
            Add Expense
          </Button>
        )}
      </div>

      {/* Filters */}
      <Card className="rounded-xl">
        <CardContent className="p-3 space-y-3">
          <div className="flex flex-col sm:flex-row gap-2">
            <div className="relative flex-1">
              <Search className="size-4 text-muted-foreground absolute left-3 top-1/2 -translate-y-1/2" />
              <Input
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search expenses..."
                aria-label="Search expenses"
                className="pl-9 min-h-11 rounded-xl"
              />
            </div>
            <select
              aria-label="Filter by person"
              value={personFilter}
              onChange={(e) => setPersonFilter(e.target.value)}
              className="min-h-11 rounded-xl border border-input bg-background px-3 text-sm"
            >
              <option value="all">All members</option>
              {members.map((m) => (
                <option key={m.id} value={m.id}>
                  {m.name}
                </option>
              ))}
            </select>
          </div>

          <div className="flex items-center gap-1.5 overflow-x-auto pb-0.5">
            <button
              type="button"
              onClick={() => setCategoryFilter("all")}
              className={`min-h-9 shrink-0 rounded-full px-3 text-xs font-semibold transition-colors ${
                categoryFilter === "all"
                  ? "bg-primary text-primary-foreground"
                  : "bg-muted text-muted-foreground hover:text-foreground"
              }`}
            >
              All
            </button>
            {EXPENSE_CATEGORIES.map((c) => (
              <button
                key={c.id}
                type="button"
                onClick={() => setCategoryFilter(c.id)}
                className={`min-h-9 shrink-0 inline-flex items-center gap-1.5 rounded-full px-3 text-xs font-semibold transition-colors ${
                  categoryFilter === c.id
                    ? "bg-primary text-primary-foreground"
                    : "bg-muted text-muted-foreground hover:text-foreground"
                }`}
              >
                <CategoryIcon category={c.id} className="size-3.5" />
                {c.label}
              </button>
            ))}
          </div>
        </CardContent>
      </Card>

      {grouped.length === 0 ? (
        <Card className="rounded-2xl border-dashed">
          <CardContent className="py-12 text-center space-y-3">
            <div className="mx-auto size-12 rounded-2xl bg-muted flex items-center justify-center">
              <Receipt className="size-6 text-muted-foreground" />
            </div>
            <div className="space-y-1">
              <h3 className="font-semibold">No expenses match yet</h3>
              <p className="text-sm text-muted-foreground max-w-sm mx-auto">
                {expenses.length === 0
                  ? "Add hotels, meals, tickets, or shared rides to track who owes whom."
                  : "Try clearing your search or category filter."}
              </p>
            </div>
            {canAdd && expenses.length === 0 && (
              <Button
                type="button"
                onClick={onAddExpense}
                className="min-h-11 rounded-xl bg-accent text-accent-foreground hover:bg-accent/90"
              >
                <Plus className="size-4 mr-1.5" />
                Add First Expense
              </Button>
            )}
          </CardContent>
        </Card>
      ) : (
        <div className="space-y-5">
          {grouped.map(([dateStr, items]) => {
            const dayTotal = items.reduce((s, e) => s + e.amount_minor, 0);
            return (
              <section key={dateStr} className="space-y-2">
                <div className="flex items-center justify-between px-1">
                  <h3 className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                    {format(parseISO(dateStr), "EEE, MMM d, yyyy")}
                  </h3>
                  <span className="text-xs font-semibold tabular-nums text-muted-foreground">
                    {formatMinor(dayTotal, trip.base_currency)}
                  </span>
                </div>

                <div className="space-y-2">
                  {items.map((exp) => {
                    const payer = memberById.get(exp.payer_id);
                    const catMeta = getCategoryMeta(exp.category);
                    const isPlanned = exp.expense_date > todayInTz;
                    const hasAdminOverride = exp.shares.some(
                      (s) => s.admin_override
                    );
                    const myShare = exp.shares.find(
                      (s) => s.member_id === me.id
                    );

                    return (
                      <Card key={exp.id} className="rounded-xl">
                        <CardContent className="p-3.5 sm:p-4 flex items-start justify-between gap-3">
                          <div className="flex items-start gap-3 min-w-0">
                            <div
                              className="size-10 rounded-xl flex items-center justify-center shrink-0 text-white"
                              style={{ backgroundColor: catMeta.color }}
                            >
                              <CategoryIcon
                                category={exp.category}
                                className="size-5"
                              />
                            </div>
                            <div className="min-w-0 space-y-1">
                              <div className="flex flex-wrap items-center gap-1.5">
                                <p className="font-semibold text-sm sm:text-base truncate">
                                  {exp.title}
                                </p>
                                {exp.is_fixed_cost && (
                                  <Badge variant="secondary" className="text-[10px]">
                                    Fixed
                                  </Badge>
                                )}
                                {isPlanned && (
                                  <Badge
                                    variant="outline"
                                    className="text-[10px] border-warning text-warning"
                                  >
                                    Planned
                                  </Badge>
                                )}
                                {hasAdminOverride && (
                                  <Badge
                                    variant="outline"
                                    className="text-[10px] border-accent text-accent"
                                  >
                                    Included by admin
                                  </Badge>
                                )}
                              </div>

                              <p className="text-xs text-muted-foreground">
                                Paid by{" "}
                                <span className="font-medium text-foreground">
                                  {payer?.name ?? "Unknown"}
                                </span>{" "}
                                · Split among {exp.shares.length} (
                                {exp.split_type})
                              </p>

                              {myShare && (
                                <p className="text-[11px] text-muted-foreground">
                                  Your share:{" "}
                                  <span className="font-medium text-foreground tabular-nums">
                                    {formatMinor(
                                      myShare.share_minor,
                                      trip.base_currency
                                    )}
                                  </span>
                                </p>
                              )}

                              {exp.notes && (
                                <p className="text-xs text-muted-foreground italic">
                                  {exp.notes}
                                </p>
                              )}
                            </div>
                          </div>

                          <div className="flex flex-col items-end gap-1.5 shrink-0">
                            <span className="font-bold text-sm sm:text-base tabular-nums">
                              {formatMinor(exp.amount_minor, trip.base_currency)}
                            </span>

                            <div className="flex items-center gap-1">
                              {exp.receipt_url && (
                                <a
                                  href={exp.receipt_url}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  aria-label={`View receipt for ${exp.title}`}
                                  className="inline-flex size-9 items-center justify-center rounded-lg text-muted-foreground hover:bg-muted hover:text-foreground"
                                >
                                  <ExternalLink className="size-4" />
                                </a>
                              )}
                              {canModify(exp) && (
                                <>
                                  <Button
                                    type="button"
                                    variant="ghost"
                                    size="icon"
                                    aria-label={`Edit ${exp.title}`}
                                    onClick={() => onEditExpense(exp)}
                                    className="size-9 rounded-lg"
                                  >
                                    <Pencil className="size-4" />
                                  </Button>
                                  <Button
                                    type="button"
                                    variant="ghost"
                                    size="icon"
                                    disabled={deletingId === exp.id}
                                    aria-label={`Delete ${exp.title}`}
                                    onClick={() => handleDelete(exp)}
                                    className="size-9 rounded-lg text-destructive hover:text-destructive"
                                  >
                                    <Trash2 className="size-4" />
                                  </Button>
                                </>
                              )}
                            </div>
                          </div>
                        </CardContent>
                      </Card>
                    );
                  })}
                </div>
              </section>
            );
          })}
        </div>
      )}
    </div>
  );
}
