"use client";

import * as React from "react";
import { AlertTriangle, Check, Loader2, ShieldAlert, Sparkles } from "lucide-react";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";
import { Badge } from "@/components/ui/badge";
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@/components/ui/tooltip";
import { CategoryIcon } from "@/components/trip/category-icon";
import { EXPENSE_CATEGORIES } from "@/lib/trip-ui-helpers";
import {
  computeEqualSplit,
  formatMinor,
  formatMinorPlain,
  getCurrencyExponent,
  getIneligibilityReason,
  getTodayTripDate,
  isMemberEligibleForDate,
  parseMoneyToMinor,
} from "@/lib/money";
import { apiFetch, ApiClientError } from "@/lib/client/api";
import type {
  Expense,
  ExpenseCategory,
  Member,
  SplitType,
  Trip,
} from "@/lib/types";
import { toast } from "sonner";

interface ExpenseSheetProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  trip: Trip;
  members: Member[];
  me: Member;
  editingExpense: Expense | null;
  onSaved: () => void;
}

export function ExpenseSheet({
  open,
  onOpenChange,
  trip,
  members,
  me,
  editingExpense,
  onSaved,
}: ExpenseSheetProps) {
  const isAdmin = me.role === "admin";
  const todayInTz = React.useMemo(
    () => getTodayTripDate(trip.timezone),
    [trip.timezone]
  );

  const [amountStr, setAmountStr] = React.useState("");
  const [title, setTitle] = React.useState("");
  const [category, setCategory] = React.useState<ExpenseCategory>("food");
  const [expenseDate, setExpenseDate] = React.useState(todayInTz);
  const [payerId, setPayerId] = React.useState(me.id);
  const [splitType, setSplitType] = React.useState<SplitType>("equal");
  const [selectedIds, setSelectedIds] = React.useState<Set<string>>(new Set());
  const [overrideIds, setOverrideIds] = React.useState<Set<string>>(new Set());
  const [exactStrings, setExactStrings] = React.useState<Record<string, string>>(
    {}
  );
  const [isFixedCost, setIsFixedCost] = React.useState(false);
  const [receiptUrl, setReceiptUrl] = React.useState("");
  const [notes, setNotes] = React.useState("");
  const [saving, setSaving] = React.useState(false);
  const [formError, setFormError] = React.useState<string | null>(null);

  const [conflictLatest, setConflictLatest] = React.useState<Expense | null>(
    null
  );

  // Initialize form whenever sheet opens or editingExpense changes
  React.useEffect(() => {
    if (!open) return;
    setFormError(null);
    setConflictLatest(null);

    if (editingExpense) {
      setAmountStr(formatMinorPlain(editingExpense.amount_minor, trip.base_currency));
      setTitle(editingExpense.title);
      setCategory(editingExpense.category);
      setExpenseDate(editingExpense.expense_date);
      setPayerId(editingExpense.payer_id);
      setSplitType(editingExpense.split_type);
      setIsFixedCost(editingExpense.is_fixed_cost);
      setReceiptUrl(editingExpense.receipt_url ?? "");
      setNotes(editingExpense.notes ?? "");

      const sel = new Set<string>();
      const ovr = new Set<string>();
      const exacts: Record<string, string> = {};
      for (const sh of editingExpense.shares) {
        sel.add(sh.member_id);
        if (sh.admin_override) ovr.add(sh.member_id);
        exacts[sh.member_id] = formatMinorPlain(sh.share_minor, trip.base_currency);
      }
      setSelectedIds(sel);
      setOverrideIds(ovr);
      setExactStrings(exacts);
    } else {
      setAmountStr("");
      setTitle("");
      setCategory("food");
      const defaultDate =
        todayInTz >= trip.start_date && todayInTz <= trip.end_date
          ? todayInTz
          : trip.start_date;
      setExpenseDate(defaultDate);
      setPayerId(me.id);
      setSplitType("equal");
      setIsFixedCost(false);
      setReceiptUrl("");
      setNotes("");
      setOverrideIds(new Set());
      setExactStrings({});

      const eligible = members
        .filter((m) => isMemberEligibleForDate(m, defaultDate, trip.timezone))
        .map((m) => m.id);
      setSelectedIds(new Set(eligible));
    }
  }, [open, editingExpense, members, me.id, todayInTz, trip.base_currency, trip.end_date, trip.start_date, trip.timezone]);

  // When date changes on a NEW expense, update default eligible participants cleanly
  const handleDateChange = (nextDate: string) => {
    setExpenseDate(nextDate);
    if (!editingExpense) {
      const nextSelected = new Set<string>();
      for (const m of members) {
        const eligible = isMemberEligibleForDate(m, nextDate, trip.timezone);
        if (eligible || overrideIds.has(m.id)) {
          nextSelected.add(m.id);
        }
      }
      setSelectedIds(nextSelected);
    }
  };

  const toggleParticipant = (member: Member) => {
    const eligible = isMemberEligibleForDate(member, expenseDate, trip.timezone);
    if (!eligible && !isAdmin) return;

    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(member.id)) {
        next.delete(member.id);
        setOverrideIds((ov) => {
          const nOv = new Set(ov);
          nOv.delete(member.id);
          return nOv;
        });
      } else {
        next.add(member.id);
        if (!eligible && isAdmin) {
          setOverrideIds((ov) => new Set(ov).add(member.id));
        }
      }
      return next;
    });
  };

  let parsedTotalMinor = 0;
  let amountParseError: string | null = null;
  if (amountStr.trim()) {
    try {
      parsedTotalMinor = parseMoneyToMinor(amountStr, trip.base_currency);
      if (parsedTotalMinor <= 0) {
        amountParseError = "Amount must be greater than 0";
      }
    } catch (err) {
      amountParseError =
        err instanceof Error ? err.message : "Invalid amount";
    }
  }

  const selectedArray = React.useMemo(
    () => members.filter((m) => selectedIds.has(m.id)).map((m) => m.id),
    [members, selectedIds]
  );

  // Live equal split preview
  const equalPreview = React.useMemo(() => {
    if (splitType !== "equal" || parsedTotalMinor <= 0 || selectedArray.length === 0) {
      return new Map<string, number>();
    }
    const previewId = editingExpense?.id ?? "preview-expense";
    const shares = computeEqualSplit(previewId, parsedTotalMinor, selectedArray);
    return new Map(shares.map((s) => [s.member_id, s.share_minor]));
  }, [splitType, parsedTotalMinor, selectedArray, editingExpense?.id]);

  // Live exact split sum & remaining
  const exactComputation = React.useMemo(() => {
    let sum = 0;
    let valid = true;
    const map = new Map<string, number>();
    for (const id of selectedArray) {
      const raw = (exactStrings[id] ?? "").trim();
      if (!raw) {
        map.set(id, 0);
        continue;
      }
      try {
        const val = parseMoneyToMinor(raw, trip.base_currency);
        map.set(id, val);
        sum += val;
      } catch {
        valid = false;
      }
    }
    return {
      map,
      sum,
      remaining: parsedTotalMinor - sum,
      valid,
    };
  }, [selectedArray, exactStrings, parsedTotalMinor, trip.base_currency]);

  const handleAutoFillRemainder = () => {
    if (selectedArray.length === 0 || parsedTotalMinor <= 0) return;
    // Find last selected participant or first empty one
    const emptyId =
      selectedArray.find((id) => !(exactStrings[id] ?? "").trim()) ??
      selectedArray[selectedArray.length - 1]!;
    const currentForTarget = exactComputation.map.get(emptyId) ?? 0;
    const targetVal = Math.max(0, currentForTarget + exactComputation.remaining);
    setExactStrings((prev) => ({
      ...prev,
      [emptyId]: formatMinorPlain(targetVal, trip.base_currency),
    }));
  };

  const submitSave = async (overrideVersion?: number) => {
    setFormError(null);
    if (!title.trim()) {
      setFormError("Please enter an expense title.");
      return;
    }
    if (amountParseError || parsedTotalMinor <= 0) {
      setFormError(amountParseError ?? "Please enter a valid amount.");
      return;
    }
    if (selectedArray.length === 0) {
      setFormError("Select at least one participant.");
      return;
    }

    if (splitType === "exact") {
      if (!exactComputation.valid) {
        setFormError("One or more exact share amounts are invalid.");
        return;
      }
      if (exactComputation.remaining !== 0) {
        setFormError(
          `Exact shares must sum to ${formatMinor(
            parsedTotalMinor,
            trip.base_currency
          )} (off by ${formatMinor(
            Math.abs(exactComputation.remaining),
            trip.base_currency
          )}).`
        );
        return;
      }
    }

    setSaving(true);
    try {
      const participants = selectedArray.map((memberId) => {
        const member = members.find((m) => m.id === memberId)!;
        const eligible = isMemberEligibleForDate(
          member,
          expenseDate,
          trip.timezone
        );
        return {
          member_id: memberId,
          ...(splitType === "exact"
            ? { share_minor: exactComputation.map.get(memberId) ?? 0 }
            : {}),
          ...(!eligible && isAdmin && overrideIds.has(memberId)
            ? { admin_override: true }
            : {}),
        };
      });

      const payload = {
        title: title.trim(),
        amount_minor: parsedTotalMinor,
        category,
        expense_date: expenseDate,
        payer_id: payerId,
        split_type: splitType,
        is_fixed_cost: isFixedCost,
        notes: notes.trim(),
        receipt_url: receiptUrl.trim() || null,
        participants,
        ...(editingExpense
          ? { expected_version: overrideVersion ?? editingExpense.version }
          : {}),
      };

      const url = editingExpense
        ? `/api/trips/${trip.id}/expenses/${editingExpense.id}`
        : `/api/trips/${trip.id}/expenses`;

      await apiFetch(url, {
        method: editingExpense ? "PATCH" : "POST",
        tripId: trip.id,
        body: JSON.stringify(payload),
      });

      toast.success(editingExpense ? "Expense updated" : "Expense added");
      setConflictLatest(null);
      onSaved();
      onOpenChange(false);
    } catch (err) {
      if (err instanceof ApiClientError && err.status === 409 && err.code === "CONFLICT") {
        const details = err.details as { latest?: Expense } | undefined;
        if (details?.latest) {
          setConflictLatest(details.latest);
          return;
        }
      }
      const msg =
        err instanceof ApiClientError ? err.message : "Failed to save expense";
      setFormError(msg);
      toast.error(msg);
    } finally {
      setSaving(false);
    }
  };

  const exponent = getCurrencyExponent(trip.base_currency);

  return (
    <>
      <Sheet open={open} onOpenChange={onOpenChange}>
        <SheetContent
          side="bottom"
          className="max-h-[92vh] overflow-y-auto rounded-t-2xl sm:max-w-xl sm:mx-auto sm:rounded-2xl sm:bottom-4 p-0"
        >
          <SheetHeader className="border-b border-border px-5 py-4 sticky top-0 bg-popover z-10">
            <SheetTitle className="text-lg">
              {editingExpense ? "Edit Expense" : "Add Expense"}
            </SheetTitle>
            <SheetDescription>
              Tap amount, pick category, and split fairly in {trip.base_currency}.
            </SheetDescription>
          </SheetHeader>

          <form
            onSubmit={(e) => {
              e.preventDefault();
              void submitSave();
            }}
            className="p-5 space-y-5"
          >
            {formError && (
              <div
                role="alert"
                className="rounded-xl border border-destructive/40 bg-destructive/10 px-4 py-3 text-sm text-destructive"
              >
                {formError}
              </div>
            )}

            {/* Big amount input */}
            <div className="rounded-2xl border border-border bg-muted/30 p-4 text-center space-y-1">
              <Label
                htmlFor="expense-amount"
                className="text-xs font-semibold uppercase tracking-wider text-muted-foreground"
              >
                Amount ({trip.base_currency})
              </Label>
              <Input
                id="expense-amount"
                type="text"
                inputMode={exponent === 0 ? "numeric" : "decimal"}
                required
                autoFocus
                placeholder={exponent === 0 ? "0" : "0.00"}
                value={amountStr}
                onChange={(e) => setAmountStr(e.target.value)}
                className="border-0 bg-transparent text-center text-4xl font-extrabold tracking-tight shadow-none focus-visible:ring-0 h-14 tabular-nums"
              />
              {amountParseError && (
                <p className="text-xs text-destructive">{amountParseError}</p>
              )}
            </div>

            {/* Title */}
            <div className="space-y-1.5">
              <Label htmlFor="expense-title">What was it for?</Label>
              <Input
                id="expense-title"
                required
                maxLength={160}
                placeholder="e.g. Jaipur hotel, Lunch, Scooter rental"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                className="min-h-11 rounded-xl"
              />
            </div>

            {/* Category chips */}
            <div className="space-y-2">
              <Label>Category</Label>
              <div className="grid grid-cols-3 sm:grid-cols-6 gap-2">
                {EXPENSE_CATEGORIES.map((cat) => {
                  const active = category === cat.id;
                  return (
                    <button
                      key={cat.id}
                      type="button"
                      onClick={() => setCategory(cat.id)}
                      className={`min-h-11 flex flex-col items-center justify-center gap-1 rounded-xl border px-2 py-2 text-xs font-medium transition-colors ${
                        active
                          ? "border-primary bg-primary text-primary-foreground shadow-xs"
                          : "border-border bg-background text-muted-foreground hover:bg-muted"
                      }`}
                    >
                      <CategoryIcon category={cat.id} className="size-4" />
                      <span>{cat.label}</span>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Date & Fixed Toggle */}
            <div className="grid gap-4 sm:grid-cols-2">
              <div className="space-y-1.5">
                <Label htmlFor="expense-date">Date</Label>
                <Input
                  id="expense-date"
                  type="date"
                  required
                  value={expenseDate}
                  onChange={(e) => handleDateChange(e.target.value)}
                  className="min-h-11 rounded-xl"
                />
              </div>

              <div className="flex items-center justify-between rounded-xl border border-border px-3.5 py-2.5 min-h-11">
                <div className="pr-2">
                  <p className="text-sm font-medium">Fixed / pre-booked</p>
                  <p className="text-[11px] text-muted-foreground">
                    Counts in budget even if dated ahead
                  </p>
                </div>
                <Switch
                  checked={isFixedCost}
                  onCheckedChange={setIsFixedCost}
                  aria-label="Fixed or pre-booked cost"
                />
              </div>
            </div>

            {/* Paid by */}
            <div className="space-y-2">
              <Label>Paid by</Label>
              <div className="flex flex-wrap gap-2">
                {members.map((m) => {
                  const active = payerId === m.id;
                  return (
                    <button
                      key={m.id}
                      type="button"
                      onClick={() => setPayerId(m.id)}
                      className={`min-h-10 inline-flex items-center gap-2 rounded-full border px-3.5 py-1.5 text-sm font-medium transition-colors ${
                        active
                          ? "border-primary bg-primary text-primary-foreground"
                          : "border-border bg-background hover:bg-muted"
                      }`}
                    >
                      <span
                        className="size-5 rounded-full text-[10px] font-bold text-white flex items-center justify-center"
                        style={{ backgroundColor: m.color }}
                      >
                        {m.name.slice(0, 1).toUpperCase()}
                      </span>
                      <span>
                        {m.name}
                        {m.id === me.id ? " (You)" : ""}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Split Type & Participants */}
            <div className="space-y-3 rounded-2xl border border-border p-4">
              <div className="flex items-center justify-between gap-2">
                <Label className="text-sm font-semibold">
                  Split among ({selectedArray.length})
                </Label>
                <div className="inline-flex rounded-xl border border-border p-0.5 bg-muted/50">
                  <button
                    type="button"
                    onClick={() => setSplitType("equal")}
                    className={`min-h-8 rounded-lg px-3 text-xs font-semibold transition-colors ${
                      splitType === "equal"
                        ? "bg-card text-foreground shadow-xs"
                        : "text-muted-foreground"
                    }`}
                  >
                    Equal
                  </button>
                  <button
                    type="button"
                    onClick={() => setSplitType("exact")}
                    className={`min-h-8 rounded-lg px-3 text-xs font-semibold transition-colors ${
                      splitType === "exact"
                        ? "bg-card text-foreground shadow-xs"
                        : "text-muted-foreground"
                    }`}
                  >
                    Exact
                  </button>
                </div>
              </div>

              <div className="space-y-2">
                {members.map((m) => {
                  const eligible = isMemberEligibleForDate(
                    m,
                    expenseDate,
                    trip.timezone
                  );
                  const reason = getIneligibilityReason(
                    m,
                    expenseDate,
                    trip.timezone
                  );
                  const selected = selectedIds.has(m.id);
                  const overridden = !eligible && selected;

                  const chip = (
                    <button
                      type="button"
                      disabled={!eligible && !isAdmin}
                      onClick={() => toggleParticipant(m)}
                      className={`min-h-11 flex-1 flex items-center justify-between gap-2 rounded-xl border px-3 py-2 text-left text-sm transition-colors ${
                        selected
                          ? "border-primary bg-primary/8 text-foreground"
                          : "border-border text-muted-foreground hover:bg-muted/50"
                      } ${!eligible && !isAdmin ? "opacity-45 cursor-not-allowed" : ""}`}
                    >
                      <div className="flex items-center gap-2 min-w-0">
                        <span
                          className={`size-5 rounded-md border flex items-center justify-center shrink-0 ${
                            selected
                              ? "bg-primary border-primary text-primary-foreground"
                              : "border-input"
                          }`}
                        >
                          {selected && <Check className="size-3.5" />}
                        </span>
                        <span className="truncate font-medium">
                          {m.name}
                          {m.id === me.id ? " (You)" : ""}
                        </span>
                        {!eligible && (
                          <Badge
                            variant={overridden ? "default" : "secondary"}
                            className="text-[10px] px-1.5 py-0"
                          >
                            {overridden ? "Included by admin" : "Ineligible"}
                          </Badge>
                        )}
                      </div>

                      {splitType === "equal" && selected && parsedTotalMinor > 0 && (
                        <span className="font-mono text-xs font-semibold tabular-nums shrink-0">
                          {formatMinor(
                            equalPreview.get(m.id) ?? 0,
                            trip.base_currency
                          )}
                        </span>
                      )}
                    </button>
                  );

                  return (
                    <div key={m.id} className="flex items-center gap-2">
                      {!eligible && reason ? (
                        <Tooltip>
                          <TooltipTrigger render={<div className="flex-1 flex" />}>
                            {chip}
                          </TooltipTrigger>
                          <TooltipContent>
                            {reason}
                            {isAdmin ? " — tap to include anyway" : ""}
                          </TooltipContent>
                        </Tooltip>
                      ) : (
                        chip
                      )}

                      {splitType === "exact" && selected && (
                        <Input
                          type="text"
                          inputMode={exponent === 0 ? "numeric" : "decimal"}
                          aria-label={`Exact share for ${m.name}`}
                          placeholder={exponent === 0 ? "0" : "0.00"}
                          value={exactStrings[m.id] ?? ""}
                          onChange={(e) =>
                            setExactStrings((prev) => ({
                              ...prev,
                              [m.id]: e.target.value,
                            }))
                          }
                          className="w-28 min-h-11 rounded-xl text-right font-mono tabular-nums"
                        />
                      )}
                    </div>
                  );
                })}
              </div>

              {splitType === "exact" && (
                <div className="flex items-center justify-between gap-2 pt-2 border-t border-border text-xs">
                  <span
                    className={`font-semibold tabular-nums ${
                      exactComputation.remaining === 0
                        ? "text-success"
                        : "text-destructive"
                    }`}
                  >
                    {exactComputation.remaining === 0
                      ? "Exact split matches total"
                      : exactComputation.remaining > 0
                      ? `Remaining: ${formatMinor(
                          exactComputation.remaining,
                          trip.base_currency
                        )}`
                      : `Over by: ${formatMinor(
                          Math.abs(exactComputation.remaining),
                          trip.base_currency
                        )}`}
                  </span>
                  {exactComputation.remaining !== 0 && selectedArray.length > 0 && (
                    <Button
                      type="button"
                      variant="secondary"
                      size="sm"
                      onClick={handleAutoFillRemainder}
                      className="rounded-lg h-8 text-xs"
                    >
                      <Sparkles className="size-3 mr-1" />
                      Auto-fill remainder
                    </Button>
                  )}
                </div>
              )}

              {isAdmin &&
                members.some(
                  (m) => !isMemberEligibleForDate(m, expenseDate, trip.timezone)
                ) && (
                  <p className="flex items-center gap-1.5 text-[11px] text-muted-foreground">
                    <ShieldAlert className="size-3.5 text-accent shrink-0" />
                    <span>
                      Admin mode: tap an ineligible member to override the
                      late-joiner/leaver rule.
                    </span>
                  </p>
                )}
            </div>

            {/* Optional receipt URL & notes */}
            <div className="grid gap-3 sm:grid-cols-2">
              <div className="space-y-1.5">
                <Label htmlFor="expense-receipt">Receipt URL (optional)</Label>
                <Input
                  id="expense-receipt"
                  type="url"
                  placeholder="https://..."
                  value={receiptUrl}
                  onChange={(e) => setReceiptUrl(e.target.value)}
                  className="min-h-11 rounded-xl"
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="expense-notes">Notes (optional)</Label>
                <Textarea
                  id="expense-notes"
                  rows={1}
                  maxLength={1000}
                  placeholder="Room #402, breakfast included"
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  className="min-h-11 rounded-xl resize-none"
                />
              </div>
            </div>

            <div className="flex gap-2 pt-2">
              <Button
                type="button"
                variant="outline"
                onClick={() => onOpenChange(false)}
                className="min-h-12 flex-1 rounded-xl"
              >
                Cancel
              </Button>
              <Button
                type="submit"
                disabled={saving}
                className="min-h-12 flex-[2] rounded-xl bg-accent text-accent-foreground hover:bg-accent/90 font-semibold text-base"
              >
                {saving ? (
                  <>
                    <Loader2 className="size-4 mr-2 animate-spin" />
                    Saving...
                  </>
                ) : editingExpense ? (
                  "Save Changes"
                ) : (
                  "Save Expense"
                )}
              </Button>
            </div>
          </form>
        </SheetContent>
      </Sheet>

      {/* Optimistic Concurrency 409 Conflict Dialog */}
      <Dialog
        open={Boolean(conflictLatest)}
        onOpenChange={(v) => !v && setConflictLatest(null)}
      >
        <DialogContent className="sm:max-w-md rounded-2xl">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2 text-warning">
              <AlertTriangle className="size-5" />
              Someone else changed this expense
            </DialogTitle>
            <DialogDescription>
              Another member saved an update (version {conflictLatest?.version})
              while you were editing.
            </DialogDescription>
          </DialogHeader>

          {conflictLatest && (
            <div className="space-y-3 text-sm">
              <div className="rounded-xl border border-border bg-muted/40 p-3 space-y-1">
                <p className="text-xs font-semibold uppercase text-muted-foreground">
                  Latest Server Version
                </p>
                <p className="font-semibold">{conflictLatest.title}</p>
                <p className="font-mono text-xs">
                  {formatMinor(conflictLatest.amount_minor, trip.base_currency)} ·{" "}
                  {conflictLatest.expense_date} · {conflictLatest.category}
                </p>
              </div>

              <div className="grid grid-cols-2 gap-2">
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => {
                    setConflictLatest(null);
                    onSaved();
                    onOpenChange(false);
                  }}
                  className="min-h-11 rounded-xl"
                >
                  Keep Their Version
                </Button>
                <Button
                  type="button"
                  onClick={() => submitSave(conflictLatest.version)}
                  className="min-h-11 rounded-xl bg-primary text-primary-foreground"
                >
                  Apply My Changes
                </Button>
              </div>
            </div>
          )}
        </DialogContent>
      </Dialog>
    </>
  );
}
