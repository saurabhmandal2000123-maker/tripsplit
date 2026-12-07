"use client";

import * as React from "react";
import {
  Activity,
  ArrowRight,
  Calendar,
  MapPin,
  PieChart,
  Plus,
  Share2,
  Users,
} from "lucide-react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { computeBalances, formatMinor, getTodayTripDate } from "@/lib/money";
import { getTripDayCounter } from "@/lib/trip-ui-helpers";
import type { TripTab } from "@/components/layout/app-shell";
import type { TripSnapshot } from "@/lib/types";

interface OverviewViewProps {
  snapshot: TripSnapshot;
  onNavigateTab: (tab: TripTab) => void;
  onAddExpense: () => void;
  onOpenShare: () => void;
}

export function OverviewView({
  snapshot,
  onNavigateTab,
  onAddExpense,
  onOpenShare,
}: OverviewViewProps) {
  const { trip, members, me, stops, expenses, activity_log } = snapshot;
  const dayInfo = React.useMemo(
    () => getTripDayCounter(trip.start_date, trip.end_date, trip.timezone),
    [trip.start_date, trip.end_date, trip.timezone]
  );

  const todayInTz = React.useMemo(
    () => getTodayTripDate(trip.timezone),
    [trip.timezone]
  );

  const balanceSummary = React.useMemo(
    () =>
      computeBalances(members, expenses, todayInTz, {
        includeAllNonDeleted: trip.status === "closed",
      }),
    [members, expenses, todayInTz, trip.status]
  );

  const myNet = me ? balanceSummary.by_member[me.id]?.net_minor ?? 0 : 0;
  const memberById = React.useMemo(
    () => new Map(members.map((m) => [m.id, m])),
    [members]
  );

  const canAdd =
    trip.status === "active" &&
    me !== null &&
    (me.role === "admin" || me.left_at === null);

  const budgetPct =
    trip.budget_minor && trip.budget_minor > 0
      ? Math.min(100, Math.round((balanceSummary.total_minor / trip.budget_minor) * 100))
      : null;

  return (
    <div className="space-y-5">
      {/* Trip Header Hero */}
      <Card className="rounded-2xl overflow-hidden border-primary/20 bg-gradient-to-br from-primary to-[#1d1a8f] text-primary-foreground shadow-sm">
        <CardContent className="p-5 space-y-4">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div className="space-y-1">
              <div className="flex flex-wrap items-center gap-2">
                <Badge className="bg-accent text-accent-foreground hover:bg-accent font-semibold">
                  {dayInfo.label}
                </Badge>
                {trip.status === "closed" && (
                  <Badge variant="secondary">Closed</Badge>
                )}
              </div>
              <h2 className="text-2xl font-extrabold tracking-tight">
                {trip.name}
              </h2>
              <p className="text-sm text-primary-foreground/80 flex flex-wrap items-center gap-x-3 gap-y-1">
                <span className="inline-flex items-center gap-1">
                  <MapPin className="size-3.5 text-accent" />
                  {stops[0]?.name ?? trip.origin_name} →{" "}
                  {stops[stops.length - 1]?.name ?? trip.destination_name} (
                  {stops.length} stops)
                </span>
                <span className="inline-flex items-center gap-1">
                  <Calendar className="size-3.5 text-accent" />
                  {trip.start_date} to {trip.end_date}
                </span>
              </p>
            </div>

            <Button
              type="button"
              variant="secondary"
              size="sm"
              onClick={onOpenShare}
              className="min-h-10 rounded-xl font-semibold"
            >
              <Share2 className="size-4 mr-1.5" />
              Code: {trip.join_code}
            </Button>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-3 gap-3 pt-1">
            <div className="rounded-xl bg-white/10 p-3 backdrop-blur-xs">
              <p className="text-[11px] uppercase tracking-wider text-primary-foreground/75">
                Total Spent
              </p>
              <p className="text-lg sm:text-xl font-bold tabular-nums">
                {formatMinor(balanceSummary.total_minor, trip.base_currency)}
              </p>
            </div>
            <div className="rounded-xl bg-white/10 p-3 backdrop-blur-xs">
              <p className="text-[11px] uppercase tracking-wider text-primary-foreground/75">
                Your Balance
              </p>
              <p
                className={`text-lg sm:text-xl font-bold tabular-nums ${
                  myNet > 0
                    ? "text-green-300"
                    : myNet < 0
                    ? "text-orange-300"
                    : "text-white"
                }`}
              >
                {myNet > 0 ? "+" : ""}
                {formatMinor(myNet, trip.base_currency)}
              </p>
            </div>
            <div className="col-span-2 sm:col-span-1 rounded-xl bg-white/10 p-3 backdrop-blur-xs">
              <p className="text-[11px] uppercase tracking-wider text-primary-foreground/75">
                Group Size
              </p>
              <p className="text-lg sm:text-xl font-bold tabular-nums">
                {members.filter((m) => !m.left_at).length} active
                {members.some((m) => m.left_at)
                  ? ` · ${members.filter((m) => m.left_at).length} left`
                  : ""}
              </p>
            </div>
          </div>

          {budgetPct !== null && trip.budget_minor && (
            <div className="space-y-1.5 pt-1">
              <div className="flex justify-between text-xs text-primary-foreground/85">
                <span>Trip Budget Progress</span>
                <span className="tabular-nums">
                  {formatMinor(balanceSummary.total_minor, trip.base_currency)} /{" "}
                  {formatMinor(trip.budget_minor, trip.base_currency)} ({budgetPct}%)
                </span>
              </div>
              <div className="h-2 rounded-full bg-white/20 overflow-hidden">
                <div
                  className={`h-full rounded-full transition-all ${
                    budgetPct >= 100 ? "bg-red-400" : "bg-accent"
                  }`}
                  style={{ width: `${budgetPct}%` }}
                />
              </div>
            </div>
          )}
        </CardContent>
      </Card>

      {/* Quick Actions */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
        {canAdd && (
          <Button
            type="button"
            onClick={onAddExpense}
            className="min-h-12 rounded-xl bg-accent text-accent-foreground hover:bg-accent/90 font-semibold"
          >
            <Plus className="size-4 mr-1.5" />
            Add Expense
          </Button>
        )}
        <Button
          type="button"
          variant="outline"
          onClick={() => onNavigateTab("route")}
          className="min-h-12 rounded-xl"
        >
          <MapPin className="size-4 mr-1.5 text-primary dark:text-accent" />
          Route ({stops.length})
        </Button>
        <Button
          type="button"
          variant="outline"
          onClick={() => onNavigateTab("people")}
          className="min-h-12 rounded-xl"
        >
          <Users className="size-4 mr-1.5 text-primary dark:text-accent" />
          People ({members.length})
        </Button>
        <Button
          type="button"
          variant="outline"
          onClick={() => onNavigateTab("analysis")}
          className="min-h-12 rounded-xl"
        >
          <PieChart className="size-4 mr-1.5 text-accent" />
          {trip.status === "closed" ? "Settlement" : "Analysis"}
        </Button>
      </div>

      {/* Group Balances Summary + Latest Activity */}
      <div className="grid gap-4 md:grid-cols-2">
        <Card className="rounded-2xl">
          <CardHeader className="pb-2 flex flex-row items-center justify-between">
            <CardTitle className="text-base">Group Balances</CardTitle>
            <Button
              type="button"
              variant="ghost"
              size="sm"
              onClick={() => onNavigateTab("balances")}
              className="text-xs"
            >
              See all <ArrowRight className="size-3.5 ml-1" />
            </Button>
          </CardHeader>
          <CardContent className="divide-y divide-border">
            {balanceSummary.balances.map((b) => {
              const m = memberById.get(b.member_id);
              if (!m) return null;
              return (
                <div
                  key={m.id}
                  className="py-2.5 flex items-center justify-between gap-2 text-sm"
                >
                  <div className="flex items-center gap-2 min-w-0">
                    <span
                      className="size-7 rounded-full flex items-center justify-center text-xs font-bold text-white shrink-0"
                      style={{ backgroundColor: m.color }}
                    >
                      {m.name.slice(0, 1).toUpperCase()}
                    </span>
                    <span className="truncate font-medium">
                      {m.name}
                      {me?.id === m.id ? " (You)" : ""}
                    </span>
                  </div>
                  <span
                    className={`font-semibold tabular-nums ${
                      b.net_minor > 0
                        ? "text-success"
                        : b.net_minor < 0
                        ? "text-destructive"
                        : "text-muted-foreground"
                    }`}
                  >
                    {b.net_minor > 0 ? "+" : ""}
                    {formatMinor(b.net_minor, trip.base_currency)}
                  </span>
                </div>
              );
            })}
          </CardContent>
        </Card>

        <Card className="rounded-2xl">
          <CardHeader className="pb-2">
            <CardTitle className="text-base flex items-center gap-2">
              <Activity className="size-4 text-accent" />
              Latest Activity
            </CardTitle>
          </CardHeader>
          <CardContent>
            {activity_log.length === 0 ? (
              <p className="text-sm text-muted-foreground py-4">
                No activity recorded yet.
              </p>
            ) : (
              <ul className="space-y-2.5">
                {activity_log.slice(0, 8).map((item) => (
                  <li
                    key={item.id}
                    className="flex items-start justify-between gap-2 text-xs border-b border-border/60 pb-2 last:border-0 last:pb-0"
                  >
                    <span className="text-foreground leading-relaxed">
                      {item.summary}
                    </span>
                    <span className="text-muted-foreground shrink-0">
                      {new Date(item.created_at).toLocaleTimeString([], {
                        hour: "2-digit",
                        minute: "2-digit",
                      })}
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
