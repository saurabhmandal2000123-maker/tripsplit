"use client";

import * as React from "react";
import {
  BarChart,
  Bar,
  CartesianGrid,
  Cell,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
  Legend,
} from "recharts";
import {
  ArrowRight,
  Check,
  CheckCircle2,
  Copy,
  Download,
  Lock,
  Printer,
  Share2,
  Trash2,
} from "lucide-react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import {
  computeTripAnalysis,
  formatMinor,
  formatMinorPlain,
  getCurrencyExponent,
  getTodayTripDate,
} from "@/lib/money";
import {
  buildUpiDeepLink,
  getCategoryMeta,
} from "@/lib/trip-ui-helpers";
import { apiFetch, ApiClientError } from "@/lib/client/api";
import type {
  Expense,
  Member,
  SettlementPayment,
  Trip,
} from "@/lib/types";
import { toast } from "sonner";

interface AnalysisViewProps {
  trip: Trip;
  members: Member[];
  me: Member | null;
  expenses: Expense[];
  payments: SettlementPayment[];
  readOnly?: boolean;
  onMutated?: () => void;
  onRequestCloseTrip?: () => void;
}

export function AnalysisView({
  trip,
  members,
  me,
  expenses,
  payments,
  readOnly = false,
  onMutated,
  onRequestCloseTrip,
}: AnalysisViewProps) {
  const [mounted, setMounted] = React.useState(false);
  const [busyTransferKey, setBusyTransferKey] = React.useState<string | null>(
    null
  );

  React.useEffect(() => {
    setMounted(true);
  }, []);

  const todayInTz = React.useMemo(
    () => getTodayTripDate(trip.timezone),
    [trip.timezone]
  );

  const analysis = React.useMemo(
    () => computeTripAnalysis(trip, members, expenses, payments, todayInTz),
    [trip, members, expenses, payments, todayInTz]
  );

  const memberById = React.useMemo(
    () => new Map(members.map((m) => [m.id, m])),
    [members]
  );

  const exponent = getCurrencyExponent(trip.base_currency);
  const divisor = Math.pow(10, exponent);

  const pieData = React.useMemo(
    () =>
      analysis.by_category
        .filter((c) => c.amount_minor > 0)
        .map((c) => {
          const meta = getCategoryMeta(c.category);
          return {
            name: meta.label,
            value: c.amount_minor / divisor,
            amount_minor: c.amount_minor,
            percentage: c.percentage,
            color: meta.color,
          };
        }),
    [analysis.by_category, divisor]
  );

  const barData = React.useMemo(
    () =>
      analysis.by_day.map((d) => ({
        label: d.label,
        date: d.date,
        Fixed: d.fixed_minor / divisor,
        Variable: d.variable_minor / divisor,
        Total: d.amount_minor / divisor,
      })),
    [analysis.by_day, divisor]
  );

  const fixedTotal = React.useMemo(
    () =>
      analysis.by_day.reduce((sum, d) => sum + d.fixed_minor, 0),
    [analysis.by_day]
  );
  const variableTotal = analysis.total_minor - fixedTotal;

  const handleMarkPaid = async (
    from: string,
    to: string,
    amountMinor: number
  ) => {
    if (readOnly) return;
    const key = `${from}-${to}-${amountMinor}`;
    setBusyTransferKey(key);
    try {
      await apiFetch(`/api/trips/${trip.id}/settlements`, {
        method: "POST",
        tripId: trip.id,
        body: JSON.stringify({
          from_member: from,
          to_member: to,
          amount_minor: amountMinor,
        }),
      });
      toast.success("Settlement transfer marked as paid");
      onMutated?.();
    } catch (err) {
      toast.error(
        err instanceof ApiClientError ? err.message : "Failed to mark paid"
      );
    } finally {
      setBusyTransferKey(null);
    }
  };

  const handleUnmarkPayment = async (paymentId: string) => {
    if (readOnly) return;
    try {
      await apiFetch(`/api/trips/${trip.id}/settlements/${paymentId}`, {
        method: "DELETE",
        tripId: trip.id,
      });
      toast.success("Unmarked settlement payment");
      onMutated?.();
    } catch (err) {
      toast.error(
        err instanceof ApiClientError ? err.message : "Failed to unmark"
      );
    }
  };

  const exportCsv = () => {
    const escapeCsv = (val: string) => `"${val.replace(/"/g, '""')}"`;
    const rows: string[] = [];
    rows.push(
      ["Type", "Date", "Title/Detail", "Category", "Paid By", "Amount", "Currency"].join(",")
    );

    for (const exp of expenses) {
      const payer = memberById.get(exp.payer_id)?.name ?? exp.payer_id;
      rows.push(
        [
          "Expense",
          exp.expense_date,
          escapeCsv(exp.title),
          exp.category,
          escapeCsv(payer),
          formatMinorPlain(exp.amount_minor, trip.base_currency),
          trip.base_currency,
        ].join(",")
      );
    }

    rows.push("");
    rows.push(["Settlement Plan", "From", "To", "Amount", "Currency"].join(","));
    for (const tr of analysis.remaining_settlement) {
      rows.push(
        [
          "Transfer",
          escapeCsv(memberById.get(tr.from)?.name ?? tr.from),
          escapeCsv(memberById.get(tr.to)?.name ?? tr.to),
          formatMinorPlain(tr.amount_minor, trip.base_currency),
          trip.base_currency,
        ].join(",")
      );
    }

    const blob = new Blob([rows.join("\n")], { type: "text/csv;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `${trip.name.toLowerCase().replace(/[^a-z0-9]+/g, "-")}-tripsplit.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const shareSummaryText = React.useMemo(() => {
    const lines = [
      `*${trip.name}* — TripSplit Settlement`,
      `Total: ${formatMinor(analysis.total_minor, trip.base_currency)} (${analysis.days_count} days)`,
      "",
      analysis.remaining_settlement.length === 0
        ? "All settled up!"
        : "Transfers needed:",
      ...analysis.remaining_settlement.map((t) => {
        const f = memberById.get(t.from)?.name ?? "Unknown";
        const to = memberById.get(t.to)?.name ?? "Unknown";
        return `• ${f} → ${to}: ${formatMinor(t.amount_minor, trip.base_currency)}`;
      }),
    ];
    return lines.join("\n");
  }, [trip.name, trip.base_currency, analysis, memberById]);

  const copyReportLink = async () => {
    const url = `${window.location.origin}/trip/${trip.id}/report?code=${trip.join_code}`;
    try {
      await navigator.clipboard.writeText(url);
      toast.success("Read-only report link copied!");
    } catch {
      toast.error("Could not copy link");
    }
  };

  return (
    <div className="space-y-5">
      {/* Header + Actions */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <div className="flex items-center gap-2">
            <h2 className="text-xl font-bold tracking-tight">
              Trip Analysis &amp; Settlement
            </h2>
            <Badge
              variant={trip.status === "closed" ? "default" : "secondary"}
              className="text-xs"
            >
              {trip.status === "closed" ? (
                <>
                  <Lock className="size-3 mr-1" />
                  Final Closed Report
                </>
              ) : (
                "Live Preview"
              )}
            </Badge>
          </div>
          <p className="text-sm text-muted-foreground">
            {trip.name} · {trip.start_date} to {trip.end_date} ·{" "}
            {trip.base_currency}
          </p>
        </div>

        <div className="no-print flex flex-wrap items-center gap-2">
          {!readOnly && trip.status === "active" && me?.role === "admin" && onRequestCloseTrip && (
            <Button
              type="button"
              onClick={onRequestCloseTrip}
              className="min-h-10 rounded-xl bg-accent text-accent-foreground hover:bg-accent/90 text-xs font-semibold"
            >
              Close Trip
            </Button>
          )}
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={exportCsv}
            className="min-h-10 rounded-xl text-xs"
          >
            <Download className="size-3.5 mr-1.5" />
            CSV
          </Button>
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => window.print()}
            className="min-h-10 rounded-xl text-xs"
          >
            <Printer className="size-3.5 mr-1.5" />
            Print
          </Button>
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={copyReportLink}
            className="min-h-10 rounded-xl text-xs"
          >
            <Copy className="size-3.5 mr-1.5" />
            Read-Only Link
          </Button>
        </div>
      </div>

      {/* Stat Cards */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <Card className="rounded-xl">
          <CardContent className="p-4 space-y-1">
            <p className="text-xs text-muted-foreground">Total Trip Cost</p>
            <p className="text-2xl font-extrabold tabular-nums text-primary dark:text-accent">
              {formatMinor(analysis.total_minor, trip.base_currency)}
            </p>
            <p className="text-[11px] text-muted-foreground">
              {analysis.expense_count} expense{analysis.expense_count === 1 ? "" : "s"}
            </p>
          </CardContent>
        </Card>
        <Card className="rounded-xl">
          <CardContent className="p-4 space-y-1">
            <p className="text-xs text-muted-foreground">Per Day Avg</p>
            <p className="text-2xl font-bold tabular-nums">
              {formatMinor(analysis.cost_per_day_minor, trip.base_currency)}
            </p>
            <p className="text-[11px] text-muted-foreground">
              Across {analysis.days_count} day{analysis.days_count === 1 ? "" : "s"}
            </p>
          </CardContent>
        </Card>
        <Card className="rounded-xl">
          <CardContent className="p-4 space-y-1">
            <p className="text-xs text-muted-foreground">Per Person Avg</p>
            <p className="text-2xl font-bold tabular-nums">
              {formatMinor(analysis.cost_per_person_minor, trip.base_currency)}
            </p>
            <p className="text-[11px] text-muted-foreground">
              {analysis.active_members_count} people
            </p>
          </CardContent>
        </Card>
        <Card className="rounded-xl">
          <CardContent className="p-4 space-y-1">
            <p className="text-xs text-muted-foreground">Fixed vs Variable</p>
            <p className="text-sm font-bold tabular-nums">
              Fixed: {formatMinor(fixedTotal, trip.base_currency)}
            </p>
            <p className="text-xs text-muted-foreground tabular-nums">
              Variable: {formatMinor(variableTotal, trip.base_currency)}
            </p>
          </CardContent>
        </Card>
      </div>

      {/* Settlement Plan */}
      <Card className="rounded-2xl border-primary/20">
        <CardHeader className="pb-2 flex flex-row flex-wrap items-center justify-between gap-2">
          <div>
            <CardTitle className="text-base">
              Minimized Settlement Plan ({analysis.remaining_settlement.length}{" "}
              remaining)
            </CardTitle>
            <p className="text-xs text-muted-foreground">
              Optimal debt simplification collapses circular debts and independent
              subgroups.
            </p>
          </div>
          <a
            href={`https://wa.me/?text=${encodeURIComponent(shareSummaryText)}`}
            target="_blank"
            rel="noopener noreferrer"
            className="no-print inline-flex min-h-9 items-center gap-1.5 rounded-xl bg-[#25D366] px-3 text-xs font-semibold text-white hover:opacity-90"
          >
            <Share2 className="size-3.5" />
            WhatsApp Summary
          </a>
        </CardHeader>
        <CardContent className="space-y-4">
          {analysis.remaining_settlement.length === 0 ? (
            <div className="py-6 text-center space-y-2">
              <CheckCircle2 className="size-9 text-success mx-auto" />
              <p className="text-sm font-semibold">
                {analysis.settlement.length === 0
                  ? "No transfers required — everyone is already even!"
                  : "All settlement transfers have been marked paid!"}
              </p>
            </div>
          ) : (
            <div className="space-y-2.5">
              {analysis.remaining_settlement.map((tr) => {
                const from = memberById.get(tr.from);
                const to = memberById.get(tr.to);
                const key = `${tr.from}-${tr.to}-${tr.amount_minor}`;
                const canUpi =
                  trip.base_currency === "INR" && Boolean(to?.upi_id);

                return (
                  <div
                    key={key}
                    className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-border p-3.5"
                  >
                    <div className="flex items-center gap-2 text-sm">
                      <span className="font-semibold">
                        {from?.name ?? "Unknown"}
                      </span>
                      <ArrowRight className="size-4 text-accent" />
                      <span className="font-semibold">
                        {to?.name ?? "Unknown"}
                      </span>
                    </div>

                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-extrabold text-base tabular-nums text-primary dark:text-accent">
                        {formatMinor(tr.amount_minor, trip.base_currency)}
                      </span>
                      {canUpi && to?.upi_id && (
                        <a
                          href={buildUpiDeepLink(
                            to.upi_id,
                            to.name,
                            tr.amount_minor,
                            trip.base_currency,
                            `${trip.name} settle-up`
                          )}
                          className="no-print inline-flex min-h-9 items-center rounded-lg bg-primary px-3 text-xs font-semibold text-primary-foreground hover:bg-primary/90"
                        >
                          Pay UPI
                        </a>
                      )}
                      {!readOnly && (
                        <Button
                          type="button"
                          variant="outline"
                          size="sm"
                          disabled={busyTransferKey === key}
                          onClick={() =>
                            handleMarkPaid(tr.from, tr.to, tr.amount_minor)
                          }
                          className="no-print min-h-9 rounded-lg text-xs"
                        >
                          <Check className="size-3.5 mr-1 text-success" />
                          Mark Paid
                        </Button>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}

          {payments.length > 0 && (
            <div className="pt-3 border-t border-border space-y-2">
              <p className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                Recorded Payments ({payments.length})
              </p>
              {payments.map((p) => (
                <div
                  key={p.id}
                  className="flex items-center justify-between rounded-xl bg-success/10 px-3 py-2 text-xs"
                >
                  <span>
                    <strong className="text-foreground">
                      {memberById.get(p.from_member)?.name ?? "Member"}
                    </strong>{" "}
                    paid{" "}
                    <strong className="text-foreground">
                      {memberById.get(p.to_member)?.name ?? "Member"}
                    </strong>{" "}
                    <span className="font-mono font-semibold">
                      {formatMinor(p.amount_minor, trip.base_currency)}
                    </span>
                  </span>
                  {!readOnly && (
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon"
                      aria-label="Unmark payment"
                      onClick={() => handleUnmarkPayment(p.id)}
                      className="no-print size-7 text-muted-foreground hover:text-destructive"
                    >
                      <Trash2 className="size-3.5" />
                    </Button>
                  )}
                </div>
              ))}
            </div>
          )}
        </CardContent>
      </Card>

      {/* Charts */}
      <div className="grid gap-4 lg:grid-cols-2">
        <Card className="rounded-2xl">
          <CardHeader className="pb-2">
            <CardTitle className="text-base">Category Breakdown</CardTitle>
          </CardHeader>
          <CardContent className="space-y-4">
            {pieData.length === 0 ? (
              <p className="text-sm text-muted-foreground py-8 text-center">
                No expenses recorded yet.
              </p>
            ) : (
              <>
                <div className="h-60 w-full">
                  {mounted && (
                    <ResponsiveContainer width="100%" height="100%">
                      <PieChart>
                        <Pie
                          data={pieData}
                          dataKey="value"
                          nameKey="name"
                          innerRadius={52}
                          outerRadius={86}
                          paddingAngle={2}
                        >
                          {pieData.map((entry) => (
                            <Cell key={entry.name} fill={entry.color} />
                          ))}
                        </Pie>
                        <Tooltip
                          formatter={(_val, _name, item) => {
                            const payload = item?.payload as
                              | { amount_minor?: number; percentage?: number }
                              | undefined;
                            return [
                              `${formatMinor(
                                payload?.amount_minor ?? 0,
                                trip.base_currency
                              )} (${payload?.percentage ?? 0}%)`,
                              String(_name ?? ""),
                            ];
                          }}
                        />
                      </PieChart>
                    </ResponsiveContainer>
                  )}
                </div>

                <div className="space-y-1.5 text-xs">
                  {analysis.by_category
                    .filter((c) => c.amount_minor > 0)
                    .map((c) => {
                      const meta = getCategoryMeta(c.category);
                      return (
                        <div
                          key={c.category}
                          className="flex items-center justify-between py-1 border-b border-border/60 last:border-0"
                        >
                          <div className="flex items-center gap-2">
                            <span
                              className="size-2.5 rounded-full"
                              style={{ backgroundColor: meta.color }}
                            />
                            <span className="font-medium">{meta.label}</span>
                            <span className="text-muted-foreground">
                              ({c.count})
                            </span>
                          </div>
                          <span className="font-semibold tabular-nums">
                            {formatMinor(c.amount_minor, trip.base_currency)} (
                            {c.percentage}%)
                          </span>
                        </div>
                      );
                    })}
                </div>
              </>
            )}
          </CardContent>
        </Card>

        <Card className="rounded-2xl">
          <CardHeader className="pb-2">
            <CardTitle className="text-base">Day-Wise Spending Trend</CardTitle>
          </CardHeader>
          <CardContent>
            {barData.length === 0 ? (
              <p className="text-sm text-muted-foreground py-8 text-center">
                No trip dates configured.
              </p>
            ) : (
              <div className="h-72 w-full">
                {mounted && (
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart data={barData}>
                      <CartesianGrid strokeDasharray="3 3" opacity={0.25} />
                      <XAxis dataKey="label" tick={{ fontSize: 11 }} />
                      <YAxis tick={{ fontSize: 11 }} />
                      <Tooltip />
                      <Legend wrapperStyle={{ fontSize: 12 }} />
                      <Bar
                        dataKey="Fixed"
                        stackId="a"
                        fill="#12106B"
                        radius={[0, 0, 0, 0]}
                      />
                      <Bar
                        dataKey="Variable"
                        stackId="a"
                        fill="#FF8A2B"
                        radius={[4, 4, 0, 0]}
                      />
                    </BarChart>
                  </ResponsiveContainer>
                )}
              </div>
            )}
          </CardContent>
        </Card>
      </div>

      {/* Paid vs Consumed Table */}
      <Card className="rounded-2xl">
        <CardHeader className="pb-2">
          <CardTitle className="text-base">
            Paid vs. Consumed per Person
          </CardTitle>
        </CardHeader>
        <CardContent className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-border text-left text-xs text-muted-foreground">
                <th className="py-2 pr-4 font-semibold">Member</th>
                <th className="py-2 px-3 font-semibold text-right">Paid</th>
                <th className="py-2 px-3 font-semibold text-right">Consumed</th>
                <th className="py-2 pl-3 font-semibold text-right">
                  Difference
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {analysis.balances.map((b) => {
                const m = memberById.get(b.member_id);
                if (!m) return null;
                return (
                  <tr key={m.id}>
                    <td className="py-2.5 pr-4 font-medium">
                      {m.name}
                      {me?.id === m.id ? " (You)" : ""}
                    </td>
                    <td className="py-2.5 px-3 text-right tabular-nums">
                      {formatMinor(b.paid_minor, trip.base_currency)}
                    </td>
                    <td className="py-2.5 px-3 text-right tabular-nums">
                      {formatMinor(b.consumed_minor, trip.base_currency)}
                    </td>
                    <td
                      className={`py-2.5 pl-3 text-right font-bold tabular-nums ${
                        b.net_minor > 0
                          ? "text-success"
                          : b.net_minor < 0
                          ? "text-destructive"
                          : "text-muted-foreground"
                      }`}
                    >
                      {b.net_minor > 0 ? "+" : ""}
                      {formatMinor(b.net_minor, trip.base_currency)}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </CardContent>
      </Card>
    </div>
  );
}
