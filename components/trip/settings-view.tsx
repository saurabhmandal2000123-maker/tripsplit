"use client";

import * as React from "react";
import { AlertTriangle, Lock, RotateCcw, Save } from "lucide-react";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet";
import { formatMinorPlain, parseMoneyToMinor } from "@/lib/money";
import { apiFetch, ApiClientError } from "@/lib/client/api";
import type { Expense, Member, Trip } from "@/lib/types";
import { toast } from "sonner";

interface SettingsViewProps {
  trip: Trip;
  me: Member;
  expenses: Expense[];
  onMutated: () => void;
  onTripClosed: () => void;
}

export function SettingsView({
  trip,
  me,
  expenses,
  onMutated,
  onTripClosed,
}: SettingsViewProps) {
  const isAdmin = me.role === "admin";
  const hasExpenses = expenses.length > 0;

  const [name, setName] = React.useState(trip.name);
  const [startDate, setStartDate] = React.useState(trip.start_date);
  const [endDate, setEndDate] = React.useState(trip.end_date);
  const [currency, setCurrency] = React.useState(trip.base_currency);
  const [budgetStr, setBudgetStr] = React.useState(
    trip.budget_minor
      ? formatMinorPlain(trip.budget_minor, trip.base_currency)
      : ""
  );
  const [saving, setSaving] = React.useState(false);
  const [closeSheetOpen, setCloseSheetOpen] = React.useState(false);
  const [closing, setClosing] = React.useState(false);

  React.useEffect(() => {
    setName(trip.name);
    setStartDate(trip.start_date);
    setEndDate(trip.end_date);
    setCurrency(trip.base_currency);
    setBudgetStr(
      trip.budget_minor
        ? formatMinorPlain(trip.budget_minor, trip.base_currency)
        : ""
    );
  }, [trip]);

  const handleSaveSettings = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!isAdmin) return;
    setSaving(true);
    try {
      let budgetMinor: number | null = null;
      if (budgetStr.trim()) {
        budgetMinor = parseMoneyToMinor(budgetStr, currency);
        if (budgetMinor <= 0) budgetMinor = null;
      }

      await apiFetch(`/api/trips/${trip.id}`, {
        method: "PATCH",
        tripId: trip.id,
        body: JSON.stringify({
          name: name.trim(),
          start_date: startDate,
          end_date: endDate,
          ...(hasExpenses ? {} : { base_currency: currency }),
          budget_minor: budgetMinor,
        }),
      });
      toast.success("Trip settings saved");
      onMutated();
    } catch (err) {
      toast.error(
        err instanceof ApiClientError ? err.message : "Failed to save settings"
      );
    } finally {
      setSaving(false);
    }
  };

  const handleCloseOrReopen = async (action: "close" | "reopen") => {
    setClosing(true);
    try {
      await apiFetch(`/api/trips/${trip.id}/close`, {
        method: "POST",
        tripId: trip.id,
        body: JSON.stringify({ action }),
      });
      toast.success(
        action === "close"
          ? "Trip closed — final settlement is ready!"
          : "Trip reopened"
      );
      setCloseSheetOpen(false);
      onMutated();
      if (action === "close") {
        onTripClosed();
      }
    } catch (err) {
      toast.error(
        err instanceof ApiClientError
          ? err.message
          : "Failed to change trip status"
      );
    } finally {
      setClosing(false);
    }
  };

  return (
    <div className="space-y-5">
      <div>
        <h2 className="text-xl font-bold tracking-tight">Trip Settings</h2>
        <p className="text-sm text-muted-foreground">
          {isAdmin
            ? "Manage trip dates, budget target, and trip closure."
            : "Only trip admins can change settings or close the trip."}
        </p>
      </div>

      <Card className="rounded-2xl">
        <CardHeader>
          <CardTitle className="text-base">General &amp; Budget</CardTitle>
          <CardDescription>
            Timezone: <span className="font-mono">{trip.timezone}</span>
          </CardDescription>
        </CardHeader>
        <CardContent>
          <form onSubmit={handleSaveSettings} className="space-y-4">
            <div className="space-y-1.5">
              <Label htmlFor="settings-name">Trip name</Label>
              <Input
                id="settings-name"
                disabled={!isAdmin || trip.status === "closed"}
                value={name}
                onChange={(e) => setName(e.target.value)}
                className="min-h-11 rounded-xl"
              />
            </div>

            <div className="grid gap-4 sm:grid-cols-2">
              <div className="space-y-1.5">
                <Label htmlFor="settings-start">Start date</Label>
                <Input
                  id="settings-start"
                  type="date"
                  disabled={!isAdmin || trip.status === "closed"}
                  value={startDate}
                  onChange={(e) => setStartDate(e.target.value)}
                  className="min-h-11 rounded-xl"
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="settings-end">End date</Label>
                <Input
                  id="settings-end"
                  type="date"
                  disabled={!isAdmin || trip.status === "closed"}
                  min={startDate}
                  value={endDate}
                  onChange={(e) => setEndDate(e.target.value)}
                  className="min-h-11 rounded-xl"
                />
              </div>
            </div>

            <div className="grid gap-4 sm:grid-cols-2">
              <div className="space-y-1.5">
                <Label htmlFor="settings-currency" className="flex items-center gap-1.5">
                  Base currency
                  {hasExpenses && <Lock className="size-3.5 text-muted-foreground" />}
                </Label>
                <Input
                  id="settings-currency"
                  disabled={!isAdmin || hasExpenses || trip.status === "closed"}
                  maxLength={3}
                  value={currency}
                  onChange={(e) => setCurrency(e.target.value.toUpperCase())}
                  className="min-h-11 rounded-xl uppercase font-mono"
                />
                {hasExpenses && (
                  <p className="text-[11px] text-muted-foreground">
                    Locked because expenses already exist.
                  </p>
                )}
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="settings-budget">
                  Optional Trip Budget ({trip.base_currency})
                </Label>
                <Input
                  id="settings-budget"
                  disabled={!isAdmin || trip.status === "closed"}
                  placeholder="e.g. 25000"
                  value={budgetStr}
                  onChange={(e) => setBudgetStr(e.target.value)}
                  className="min-h-11 rounded-xl tabular-nums"
                />
              </div>
            </div>

            {isAdmin && trip.status === "active" && (
              <Button
                type="submit"
                disabled={saving}
                className="min-h-11 rounded-xl bg-primary text-primary-foreground"
              >
                <Save className="size-4 mr-1.5" />
                {saving ? "Saving..." : "Save Settings"}
              </Button>
            )}
          </form>
        </CardContent>
      </Card>

      {/* Trip Lifecycle / Danger Zone */}
      <Card className="rounded-2xl border-warning/40">
        <CardHeader>
          <CardTitle className="text-base flex items-center gap-2">
            <AlertTriangle className="size-4 text-warning" />
            Trip Status:{" "}
            <span className="uppercase font-mono">{trip.status}</span>
          </CardTitle>
          <CardDescription>
            {trip.status === "active"
              ? "Closing the trip freezes expenses, route, and members, and locks in the final settlement."
              : "This trip is closed and read-only (settlement payments can still be ticked off)."}
          </CardDescription>
        </CardHeader>
        <CardContent>
          {isAdmin ? (
            trip.status === "active" ? (
              <Button
                type="button"
                variant="destructive"
                onClick={() => setCloseSheetOpen(true)}
                className="min-h-11 rounded-xl"
              >
                Close Trip &amp; Settle Up
              </Button>
            ) : (
              <Button
                type="button"
                variant="outline"
                disabled={closing}
                onClick={() => handleCloseOrReopen("reopen")}
                className="min-h-11 rounded-xl"
              >
                <RotateCcw className="size-4 mr-1.5" />
                {closing ? "Reopening..." : "Reopen Trip"}
              </Button>
            )
          ) : (
            <p className="text-xs text-muted-foreground">
              Ask a trip admin to {trip.status === "active" ? "close" : "reopen"}{" "}
              this trip.
            </p>
          )}
        </CardContent>
      </Card>

      {/* Close Trip Confirmation Sheet */}
      <Sheet open={closeSheetOpen} onOpenChange={setCloseSheetOpen}>
        <SheetContent
          side="bottom"
          className="rounded-t-2xl sm:max-w-lg sm:mx-auto sm:rounded-2xl sm:bottom-4 p-5 space-y-4"
        >
          <SheetHeader className="p-0">
            <SheetTitle className="text-lg">Close &ldquo;{trip.name}&rdquo;?</SheetTitle>
            <SheetDescription>
              Review what happens when you close this trip:
            </SheetDescription>
          </SheetHeader>

          <ul className="space-y-2 text-sm text-muted-foreground list-disc pl-5">
            <li>
              Expenses, route stops, and member join/leave dates become{" "}
              <strong className="text-foreground">read-only</strong>.
            </li>
            <li>
              All non-deleted expenses are included in the{" "}
              <strong className="text-foreground">final analysis &amp; minimal settlement plan</strong>.
            </li>
            <li>
              Members can still mark settlement transfers as paid, and an admin
              can reopen the trip later if needed.
            </li>
          </ul>

          <div className="flex gap-2 pt-2">
            <Button
              type="button"
              variant="outline"
              onClick={() => setCloseSheetOpen(false)}
              className="min-h-11 flex-1 rounded-xl"
            >
              Keep Active
            </Button>
            <Button
              type="button"
              disabled={closing}
              onClick={() => handleCloseOrReopen("close")}
              className="min-h-11 flex-1 rounded-xl bg-accent text-accent-foreground hover:bg-accent/90 font-semibold"
            >
              {closing ? "Closing..." : "Confirm Close & Settle"}
            </Button>
          </div>
        </SheetContent>
      </Sheet>
    </div>
  );
}
