import Link from "next/link";
import { Compass, MapPin, Receipt, Scale, Sparkles, ArrowRight } from "lucide-react";
import { BrandLogo, ThemeToggle } from "@/components/layout/app-shell";
import { RecentTrips } from "@/components/trip/recent-trips";
import { TryDemoButton } from "@/components/trip/demo-button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";

export default function LandingPage() {
  return (
    <div className="min-h-screen bg-background text-foreground flex flex-col">
      <header className="border-b border-border bg-card/80 backdrop-blur sticky top-0 z-30">
        <div className="max-w-5xl mx-auto px-4 h-16 flex items-center justify-between">
          <BrandLogo />
          <div className="flex items-center gap-2">
            <Link
              href="/join"
              className="inline-flex h-10 items-center justify-center rounded-xl px-4 text-sm font-medium text-muted-foreground hover:bg-muted hover:text-foreground transition-colors"
            >
              Join Trip
            </Link>
            <Link
              href="/create"
              className="inline-flex h-10 items-center justify-center rounded-xl bg-primary px-4 text-sm font-semibold text-primary-foreground hover:bg-primary/90 transition-colors"
            >
              Create Trip
            </Link>
            <ThemeToggle />
          </div>
        </div>
      </header>

      <main className="flex-1 max-w-5xl w-full mx-auto px-4 py-10 md:py-16 space-y-12">
        <section className="text-center space-y-6 max-w-3xl mx-auto">
          <Badge variant="secondary" className="rounded-full px-3.5 py-1 text-xs font-semibold">
            <Sparkles className="size-3.5 mr-1.5 text-accent" />
            Collaborative Multi-Stop Trip &amp; Expense Planner
          </Badge>
          <h1 className="text-3xl sm:text-5xl font-extrabold tracking-tight text-foreground">
            Plan every stop.{" "}
            <span className="text-primary dark:text-accent">Split fairly</span>{" "}
            when friends join late.
          </h1>
          <p className="text-base sm:text-lg text-muted-foreground leading-relaxed">
            Built for real group trips: multi-stop routes with travel modes,
            late-joiner and early-leaver expense rules, exact integer splitting,
            and minimal settlement transfers.
          </p>
          <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-center gap-3 pt-2">
            <TryDemoButton />
            <Link
              href="/create"
              className="inline-flex min-h-12 items-center justify-center gap-2 rounded-xl bg-primary px-6 text-base font-semibold text-primary-foreground shadow-sm hover:bg-primary/90 transition-colors"
            >
              Create a trip
              <ArrowRight className="size-4" />
            </Link>
            <Link
              href="/join"
              className="inline-flex min-h-12 items-center justify-center gap-2 rounded-xl border border-border bg-card px-6 text-base font-semibold text-foreground hover:bg-muted transition-colors"
            >
              Join with code
            </Link>
          </div>
        </section>

        <section className="grid gap-4 sm:grid-cols-3">
          <Card className="rounded-xl">
            <CardHeader className="pb-2">
              <MapPin className="size-6 text-accent mb-1" />
              <CardTitle className="text-base">Multi-Stop Routes</CardTitle>
            </CardHeader>
            <CardContent className="text-sm text-muted-foreground">
              Insert stops anywhere between origin and destination, reorder with
              drag-and-drop, and pick travel modes per leg.
            </CardContent>
          </Card>
          <Card className="rounded-xl">
            <CardHeader className="pb-2">
              <Receipt className="size-6 text-primary dark:text-accent mb-1" />
              <CardTitle className="text-base">Late-Joiner Fairness</CardTitle>
            </CardHeader>
            <CardContent className="text-sm text-muted-foreground">
              Day-granularity join and leave dates keep earlier expenses fair,
              with admin override and exact minor-unit rounding.
            </CardContent>
          </Card>
          <Card className="rounded-xl">
            <CardHeader className="pb-2">
              <Scale className="size-6 text-success mb-1" />
              <CardTitle className="text-base">Minimal Settlement</CardTitle>
            </CardHeader>
            <CardContent className="text-sm text-muted-foreground">
              End-of-trip charts, paid-vs-consumed breakdown, and optimal debt
              simplification that collapses circular debts.
            </CardContent>
          </Card>
        </section>

        <RecentTrips />
      </main>

      <footer className="border-t border-border py-6 text-center text-xs text-muted-foreground">
        <div className="inline-flex items-center gap-1.5">
          <Compass className="size-3.5 text-accent" />
          <span>TripSplit — Deterministic money math, built for real group travel</span>
        </div>
      </footer>
    </div>
  );
}
