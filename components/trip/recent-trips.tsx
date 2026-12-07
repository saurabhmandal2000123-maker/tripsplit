"use client";

import * as React from "react";
import Link from "next/link";
import { ArrowRight, History } from "lucide-react";
import { Card, CardContent } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { getRecentTrips, type RecentTripEntry } from "@/lib/client/session";

export function RecentTrips() {
  const [trips, setTrips] = React.useState<RecentTripEntry[]>([]);

  React.useEffect(() => {
    setTrips(getRecentTrips());
  }, []);

  if (trips.length === 0) return null;

  return (
    <section className="space-y-3">
      <div className="flex items-center gap-2 text-sm font-semibold text-muted-foreground">
        <History className="size-4 text-accent" />
        <span>Your Recent Trips</span>
      </div>
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {trips.slice(0, 6).map((t) => (
          <Link key={t.id} href={`/trip/${t.id}`} className="group">
            <Card className="rounded-xl transition-colors group-hover:border-primary/40">
              <CardContent className="p-4 flex items-center justify-between gap-2">
                <div className="min-w-0 space-y-1">
                  <p className="font-semibold text-sm truncate group-hover:text-primary dark:group-hover:text-accent">
                    {t.name}
                  </p>
                  <div className="flex items-center gap-1.5 text-xs text-muted-foreground">
                    <span>{t.member_name}</span>
                    <Badge variant="outline" className="text-[10px]">
                      {t.role}
                    </Badge>
                    <span className="font-mono text-[10px]">{t.join_code}</span>
                  </div>
                </div>
                <ArrowRight className="size-4 text-muted-foreground group-hover:translate-x-0.5 transition-transform shrink-0" />
              </CardContent>
            </Card>
          </Link>
        ))}
      </div>
    </section>
  );
}
