"use client";

import * as React from "react";
import Link from "next/link";
import { useParams, useSearchParams } from "next/navigation";
import { BrandLogo, ThemeToggle } from "@/components/layout/app-shell";
import { AnalysisView } from "@/components/trip/analysis-view";
import { Card, CardContent } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { apiFetch, ApiClientError } from "@/lib/client/api";
import type { TripSnapshot } from "@/lib/types";

function ReportContent() {
  const params = useParams<{ id: string }>();
  const searchParams = useSearchParams();
  const code = searchParams.get("code") ?? "";

  const [snapshot, setSnapshot] = React.useState<TripSnapshot | null>(null);
  const [error, setError] = React.useState<string | null>(null);
  const [loading, setLoading] = React.useState(true);

  React.useEffect(() => {
    if (!params.id || !code) {
      setError("Missing share code for this read-only report.");
      setLoading(false);
      return;
    }
    apiFetch<TripSnapshot>(
      `/api/trips/${params.id}/report?code=${encodeURIComponent(code)}`
    )
      .then(setSnapshot)
      .catch((err) =>
        setError(
          err instanceof ApiClientError
            ? err.message
            : "Failed to load trip report"
        )
      )
      .finally(() => setLoading(false));
  }, [params.id, code]);

  return (
    <div className="min-h-screen bg-background text-foreground flex flex-col">
      <header className="no-print border-b border-border bg-card/80 backdrop-blur sticky top-0 z-30">
        <div className="max-w-5xl mx-auto px-4 h-16 flex items-center justify-between">
          <BrandLogo />
          <div className="flex items-center gap-2">
            <Link
              href={`/trip/${params.id}`}
              className="inline-flex h-10 items-center rounded-xl border border-border px-3.5 text-xs font-semibold hover:bg-muted"
            >
              Open Interactive Trip
            </Link>
            <ThemeToggle />
          </div>
        </div>
      </header>

      <main className="flex-1 max-w-5xl w-full mx-auto px-4 py-6">
        {loading ? (
          <div className="space-y-4">
            <Skeleton className="h-24 w-full rounded-2xl" />
            <Skeleton className="h-72 w-full rounded-2xl" />
          </div>
        ) : error || !snapshot ? (
          <Card className="rounded-2xl">
            <CardContent className="p-8 text-center space-y-2">
              <h1 className="text-lg font-bold text-destructive">
                Report unavailable
              </h1>
              <p className="text-sm text-muted-foreground">{error}</p>
            </CardContent>
          </Card>
        ) : (
          <AnalysisView
            trip={snapshot.trip}
            members={snapshot.members}
            me={null}
            expenses={snapshot.expenses}
            payments={snapshot.settlement_payments}
            readOnly
          />
        )}
      </main>
    </div>
  );
}

export default function ReadOnlyTripReportPage() {
  return (
    <React.Suspense
      fallback={
        <div className="p-6 max-w-5xl mx-auto">
          <Skeleton className="h-64 w-full rounded-2xl" />
        </div>
      }
    >
      <ReportContent />
    </React.Suspense>
  );
}
