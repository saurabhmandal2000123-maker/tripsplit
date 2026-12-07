"use client";

import * as React from "react";
import Link from "next/link";
import { useParams } from "next/navigation";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { RefreshCw, Share2, WifiOff } from "lucide-react";
import { AppShell, type TripTab } from "@/components/layout/app-shell";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { OverviewView } from "@/components/trip/overview-view";
import { RouteView } from "@/components/trip/route-view";
import { ExpensesView } from "@/components/trip/expenses-view";
import { BalancesView } from "@/components/trip/balances-view";
import { PeopleView } from "@/components/trip/people-view";
import { AnalysisView } from "@/components/trip/analysis-view";
import { SettingsView } from "@/components/trip/settings-view";
import { ExpenseSheet } from "@/components/trip/expense-sheet";
import { ShareTripDialog } from "@/components/trip/share-trip-dialog";
import { StopSuggestionsPanel } from "@/components/trip/stop-suggestions-panel";
import { useTripSync } from "@/hooks/use-trip-sync";
import { apiFetch, ApiClientError } from "@/lib/client/api";
import {
  getTripToken,
  loadOfflineSnapshot,
  saveOfflineSnapshot,
} from "@/lib/client/session";
import type { Expense, TripSnapshot } from "@/lib/types";

export default function TripWorkspacePage() {
  const params = useParams<{ id: string }>();
  const tripId = params.id;
  const queryClient = useQueryClient();

  const [activeTab, setActiveTab] = React.useState<TripTab>("overview");
  const [expenseSheetOpen, setExpenseSheetOpen] = React.useState(false);
  const [editingExpense, setEditingExpense] = React.useState<Expense | null>(
    null
  );
  const [shareOpen, setShareOpen] = React.useState(false);
  const [isOfflineFallback, setIsOfflineFallback] = React.useState(false);

  const hasToken = React.useMemo(
    () => (typeof window !== "undefined" ? Boolean(getTripToken(tripId)) : true),
    [tripId]
  );

  const {
    data: snapshot,
    isLoading,
    error,
    refetch,
  } = useQuery<TripSnapshot>({
    queryKey: ["trip", tripId],
    queryFn: async () => {
      try {
        const data = await apiFetch<TripSnapshot>(`/api/trips/${tripId}`, {
          tripId,
        });
        saveOfflineSnapshot(tripId, data);
        setIsOfflineFallback(false);
        return data;
      } catch (err) {
        if (
          typeof navigator !== "undefined" &&
          !navigator.onLine
        ) {
          const cached = loadOfflineSnapshot<TripSnapshot>(tripId);
          if (cached) {
            setIsOfflineFallback(true);
            return cached.data;
          }
        }
        throw err;
      }
    },
    enabled: Boolean(tripId) && hasToken,
  });

  const handleMutated = React.useCallback(() => {
    void queryClient.invalidateQueries({ queryKey: ["trip", tripId] });
  }, [queryClient, tripId]);

  const { isOnline, checkNow } = useTripSync({
    tripId,
    currentRevision: snapshot?.trip.revision,
    myMemberId: snapshot?.me?.id,
    enabled: Boolean(snapshot && hasToken),
    onRevisionChanged: handleMutated,
  });

  if (!hasToken) {
    return (
      <div className="min-h-screen bg-background flex items-center justify-center p-4">
        <Card className="max-w-md w-full rounded-2xl">
          <CardContent className="p-6 text-center space-y-4">
            <h1 className="text-xl font-bold">Join this trip to view it</h1>
            <p className="text-sm text-muted-foreground">
              This browser doesn&apos;t have a member token for this trip yet.
              Join with your invite code or pick your existing member profile.
            </p>
            <div className="flex flex-col sm:flex-row gap-2">
              <Link
                href="/join"
                className="flex-1 inline-flex min-h-11 items-center justify-center rounded-xl bg-primary px-4 text-sm font-semibold text-primary-foreground"
              >
                Join with Code
              </Link>
              <Link
                href="/"
                className="flex-1 inline-flex min-h-11 items-center justify-center rounded-xl border border-border px-4 text-sm font-semibold"
              >
                Go Home
              </Link>
            </div>
          </CardContent>
        </Card>
      </div>
    );
  }

  if (isLoading) {
    return (
      <AppShell activeTab={activeTab} onTabChange={setActiveTab} showQuickAdd={false}>
        <div className="space-y-4">
          <Skeleton className="h-44 w-full rounded-2xl" />
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
            <Skeleton className="h-12 rounded-xl" />
            <Skeleton className="h-12 rounded-xl" />
            <Skeleton className="h-12 rounded-xl" />
            <Skeleton className="h-12 rounded-xl" />
          </div>
          <Skeleton className="h-64 w-full rounded-2xl" />
        </div>
      </AppShell>
    );
  }

  if (error || !snapshot || !snapshot.me) {
    const errMsg =
      error instanceof ApiClientError
        ? error.message
        : "Could not load trip data.";
    return (
      <div className="min-h-screen bg-background flex items-center justify-center p-4">
        <Card className="max-w-md w-full rounded-2xl">
          <CardContent className="p-6 text-center space-y-4">
            <h1 className="text-xl font-bold text-destructive">
              Unable to open trip
            </h1>
            <p className="text-sm text-muted-foreground">{errMsg}</p>
            <div className="flex gap-2 justify-center">
              <Button
                type="button"
                onClick={() => refetch()}
                className="min-h-11 rounded-xl"
              >
                Retry
              </Button>
              <Link
                href="/join"
                className="inline-flex min-h-11 items-center justify-center rounded-xl border border-border px-4 text-sm font-semibold"
              >
                Rejoin Trip
              </Link>
            </div>
          </CardContent>
        </Card>
      </div>
    );
  }

  const { trip, me, members, expenses, settlement_payments } = snapshot;
  const canAddExpense =
    trip.status === "active" && (me.role === "admin" || me.left_at === null);

  return (
    <AppShell
      activeTab={activeTab}
      onTabChange={setActiveTab}
      tripName={trip.name}
      tripSubtitle={`${trip.origin_name} → ${trip.destination_name}`}
      showQuickAdd={canAddExpense}
      onQuickAddExpense={() => {
        setEditingExpense(null);
        setExpenseSheetOpen(true);
      }}
      headerActions={
        <div className="flex items-center gap-1.5">
          <Button
            type="button"
            variant="ghost"
            size="icon"
            aria-label="Sync trip now"
            onClick={() => void checkNow().then(() => refetch())}
            className="size-9 rounded-xl"
          >
            <RefreshCw className="size-4 text-muted-foreground" />
          </Button>
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => setShareOpen(true)}
            className="h-9 rounded-xl text-xs font-semibold"
          >
            <Share2 className="size-3.5 mr-1.5" />
            <span className="hidden sm:inline">Invite</span>
            <span className="font-mono ml-1">{trip.join_code}</span>
          </Button>
        </div>
      }
      banner={
        !isOnline || isOfflineFallback ? (
          <div className="bg-warning/15 border-b border-warning/30 px-4 py-2 text-xs font-medium text-warning flex items-center justify-center gap-2">
            <WifiOff className="size-3.5" />
            Offline — showing last synced data
          </div>
        ) : null
      }
    >
      {activeTab === "overview" && (
        <OverviewView
          snapshot={snapshot}
          onNavigateTab={setActiveTab}
          onAddExpense={() => {
            setEditingExpense(null);
            setExpenseSheetOpen(true);
          }}
          onOpenShare={() => setShareOpen(true)}
        />
      )}

      {activeTab === "expenses" && (
        <ExpensesView
          trip={trip}
          members={members}
          me={me}
          expenses={expenses}
          onAddExpense={() => {
            setEditingExpense(null);
            setExpenseSheetOpen(true);
          }}
          onEditExpense={(exp) => {
            setEditingExpense(exp);
            setExpenseSheetOpen(true);
          }}
          onMutated={handleMutated}
        />
      )}

      {activeTab === "balances" && (
        <BalancesView
          trip={trip}
          members={members}
          me={me}
          expenses={expenses}
          payments={settlement_payments}
          onOpenAnalysis={() => setActiveTab("analysis")}
        />
      )}

      {activeTab === "route" && (
        <RouteView
          trip={trip}
          me={me}
          stops={snapshot.stops}
          onMutated={handleMutated}
          renderStopExtra={(stop) => (
            <StopSuggestionsPanel tripId={trip.id} stopId={stop.id} />
          )}
        />
      )}

      {activeTab === "people" && (
        <PeopleView
          trip={trip}
          members={members}
          me={me}
          onOpenShare={() => setShareOpen(true)}
          onMutated={handleMutated}
        />
      )}

      {activeTab === "settings" && (
        <SettingsView
          trip={trip}
          me={me}
          expenses={expenses}
          onMutated={handleMutated}
          onTripClosed={() => setActiveTab("analysis")}
        />
      )}

      {activeTab === "analysis" && (
        <AnalysisView
          trip={trip}
          members={members}
          me={me}
          expenses={expenses}
          payments={settlement_payments}
          onMutated={handleMutated}
          onRequestCloseTrip={() => setActiveTab("settings")}
        />
      )}

      <ExpenseSheet
        open={expenseSheetOpen}
        onOpenChange={setExpenseSheetOpen}
        trip={trip}
        members={members}
        me={me}
        editingExpense={editingExpense}
        onSaved={handleMutated}
      />

      <ShareTripDialog
        open={shareOpen}
        onOpenChange={setShareOpen}
        tripName={trip.name}
        joinCode={trip.join_code}
      />
    </AppShell>
  );
}
