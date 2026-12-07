"use client";

import * as React from "react";
import { ArrowRight, CheckCircle2, PieChart, Scale } from "lucide-react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import {
  computeBalances,
  computeMinimalSettlement,
  computeRemainingSettlement,
  formatMinor,
  getTodayTripDate,
} from "@/lib/money";
import { buildUpiDeepLink } from "@/lib/trip-ui-helpers";
import type {
  Expense,
  Member,
  SettlementPayment,
  Trip,
} from "@/lib/types";

interface BalancesViewProps {
  trip: Trip;
  members: Member[];
  me: Member;
  expenses: Expense[];
  payments: SettlementPayment[];
  onOpenAnalysis: () => void;
}

export function BalancesView({
  trip,
  members,
  me,
  expenses,
  payments,
  onOpenAnalysis,
}: BalancesViewProps) {
  const todayInTz = React.useMemo(
    () => getTodayTripDate(trip.timezone),
    [trip.timezone]
  );

  const summary = React.useMemo(
    () =>
      computeBalances(members, expenses, todayInTz, {
        includeAllNonDeleted: trip.status === "closed",
      }),
    [members, expenses, todayInTz, trip.status]
  );

  const nets = React.useMemo(() => {
    const out: Record<string, number> = {};
    for (const b of summary.balances) {
      out[b.member_id] = b.net_minor;
    }
    return out;
  }, [summary.balances]);

  const suggested = React.useMemo(
    () => computeMinimalSettlement(nets),
    [nets]
  );
  const remaining = React.useMemo(
    () => computeRemainingSettlement(nets, payments),
    [nets, payments]
  );

  const memberById = React.useMemo(
    () => new Map(members.map((m) => [m.id, m])),
    [members]
  );

  const myBalance = summary.by_member[me.id]?.net_minor ?? 0;

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h2 className="text-xl font-bold tracking-tight">Live Balances</h2>
          <p className="text-sm text-muted-foreground">
            Includes all expenses up to today plus pre-booked fixed costs.
          </p>
        </div>
        <Button
          type="button"
          variant="outline"
          onClick={onOpenAnalysis}
          className="min-h-11 rounded-xl"
        >
          <PieChart className="size-4 mr-2 text-accent" />
          View Analysis &amp; Settle
        </Button>
      </div>

      {/* My Balance Hero */}
      <Card className="rounded-2xl border-primary/20 bg-gradient-to-br from-primary/5 via-card to-accent/5">
        <CardContent className="p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="space-y-1">
            <p className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
              Your Net Position ({me.name})
            </p>
            <p
              className={`text-3xl font-extrabold tabular-nums ${
                myBalance > 0
                  ? "text-success"
                  : myBalance < 0
                  ? "text-destructive"
                  : "text-foreground"
              }`}
            >
              {myBalance > 0 ? "+" : ""}
              {formatMinor(myBalance, trip.base_currency)}
            </p>
            <p className="text-xs text-muted-foreground">
              {myBalance > 0
                ? "Others owe you this amount overall"
                : myBalance < 0
                ? "You owe this amount overall"
                : "You are all squared up"}
            </p>
          </div>
          <div className="text-left sm:text-right space-y-0.5 text-sm">
            <p className="text-muted-foreground">
              Paid:{" "}
              <span className="font-semibold text-foreground tabular-nums">
                {formatMinor(
                  summary.by_member[me.id]?.paid_minor ?? 0,
                  trip.base_currency
                )}
              </span>
            </p>
            <p className="text-muted-foreground">
              Share:{" "}
              <span className="font-semibold text-foreground tabular-nums">
                {formatMinor(
                  summary.by_member[me.id]?.consumed_minor ?? 0,
                  trip.base_currency
                )}
              </span>
            </p>
          </div>
        </CardContent>
      </Card>

      {/* Group Balances */}
      <Card className="rounded-2xl">
        <CardHeader className="pb-2">
          <CardTitle className="text-base flex items-center gap-2">
            <Scale className="size-4 text-primary dark:text-accent" />
            Group Balances
          </CardTitle>
        </CardHeader>
        <CardContent className="divide-y divide-border">
          {summary.balances.map((b) => {
            const member = memberById.get(b.member_id);
            if (!member) return null;
            const isMe = member.id === me.id;
            return (
              <div
                key={member.id}
                className="py-3 flex items-center justify-between gap-3"
              >
                <div className="flex items-center gap-3 min-w-0">
                  <span
                    className="size-9 rounded-full flex items-center justify-center text-xs font-bold text-white shrink-0"
                    style={{ backgroundColor: member.color }}
                  >
                    {member.name.slice(0, 1).toUpperCase()}
                  </span>
                  <div className="min-w-0">
                    <div className="flex items-center gap-1.5">
                      <span className="font-semibold text-sm truncate">
                        {member.name}
                      </span>
                      {isMe && (
                        <Badge variant="secondary" className="text-[10px]">
                          You
                        </Badge>
                      )}
                      {member.left_at && (
                        <Badge variant="outline" className="text-[10px]">
                          Left
                        </Badge>
                      )}
                    </div>
                    <p className="text-xs text-muted-foreground tabular-nums">
                      Paid {formatMinor(b.paid_minor, trip.base_currency)} ·
                      Consumed {formatMinor(b.consumed_minor, trip.base_currency)}
                    </p>
                  </div>
                </div>

                <div className="text-right shrink-0">
                  <p
                    className={`font-bold text-sm tabular-nums ${
                      b.net_minor > 0
                        ? "text-success"
                        : b.net_minor < 0
                        ? "text-destructive"
                        : "text-muted-foreground"
                    }`}
                  >
                    {b.net_minor > 0 ? "+" : ""}
                    {formatMinor(b.net_minor, trip.base_currency)}
                  </p>
                  <p className="text-[11px] text-muted-foreground">
                    {b.net_minor > 0
                      ? "owed to them"
                      : b.net_minor < 0
                      ? "owes"
                      : "settled"}
                  </p>
                </div>
              </div>
            );
          })}
        </CardContent>
      </Card>

      {/* Suggested Settle-up Preview */}
      <Card className="rounded-2xl">
        <CardHeader className="pb-2">
          <div className="flex items-center justify-between">
            <CardTitle className="text-base">
              Suggested Settle-Up ({remaining.length} transfer
              {remaining.length === 1 ? "" : "s"} left)
            </CardTitle>
            {payments.length > 0 && (
              <Badge variant="secondary" className="text-xs">
                {payments.length} paid
              </Badge>
            )}
          </div>
        </CardHeader>
        <CardContent>
          {remaining.length === 0 ? (
            <div className="py-6 text-center space-y-2">
              <CheckCircle2 className="size-8 text-success mx-auto" />
              <p className="text-sm font-medium">
                {suggested.length === 0
                  ? "No transfers needed — everything is balanced!"
                  : "All suggested settlement payments have been marked paid."}
              </p>
            </div>
          ) : (
            <div className="space-y-2.5">
              {remaining.map((tr, idx) => {
                const from = memberById.get(tr.from);
                const to = memberById.get(tr.to);
                const canUpi =
                  trip.base_currency === "INR" && Boolean(to?.upi_id);
                return (
                  <div
                    key={`${tr.from}-${tr.to}-${idx}`}
                    className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-border p-3"
                  >
                    <div className="flex items-center gap-2 text-sm">
                      <span className="font-semibold">
                        {from?.name ?? "Unknown"}
                      </span>
                      <ArrowRight className="size-4 text-muted-foreground" />
                      <span className="font-semibold">
                        {to?.name ?? "Unknown"}
                      </span>
                    </div>
                    <div className="flex items-center gap-2">
                      <span className="font-bold text-sm tabular-nums text-primary dark:text-accent">
                        {formatMinor(tr.amount_minor, trip.base_currency)}
                      </span>
                      {canUpi && to?.upi_id && (
                        <a
                          href={buildUpiDeepLink(
                            to.upi_id,
                            to.name,
                            tr.amount_minor,
                            trip.base_currency
                          )}
                          className="inline-flex h-8 items-center rounded-lg bg-primary px-2.5 text-xs font-semibold text-primary-foreground hover:bg-primary/90"
                        >
                          Pay UPI
                        </a>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
