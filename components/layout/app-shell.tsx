"use client";

import * as React from "react";
import Link from "next/link";
import {
  Compass,
  MapPin,
  Receipt,
  Scale,
  Users,
  PieChart,
  Settings,
  Sun,
  Moon,
  Plus,
} from "lucide-react";
import { cn } from "cn";
import { Button } from "@/components/ui/button";
import { useTheme } from "@/components/providers";

export type TripTab =
  | "overview"
  | "route"
  | "expenses"
  | "balances"
  | "people"
  | "analysis"
  | "settings";

interface NavItem {
  id: TripTab;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
  mobileVisible?: boolean;
}

export const TRIP_NAV_ITEMS: NavItem[] = [
  { id: "overview", label: "Overview", icon: Compass, mobileVisible: true },
  { id: "route", label: "Route", icon: MapPin, mobileVisible: true },
  { id: "expenses", label: "Expenses", icon: Receipt, mobileVisible: true },
  { id: "balances", label: "Balances", icon: Scale, mobileVisible: true },
  { id: "people", label: "People", icon: Users, mobileVisible: true },
  { id: "analysis", label: "Settle", icon: PieChart, mobileVisible: false },
  { id: "settings", label: "Settings", icon: Settings, mobileVisible: false },
];

interface AppShellProps {
  activeTab: TripTab;
  onTabChange: (tab: TripTab) => void;
  tripName?: string;
  tripSubtitle?: string;
  headerActions?: React.ReactNode;
  banner?: React.ReactNode;
  onQuickAddExpense?: () => void;
  showQuickAdd?: boolean;
  children: React.ReactNode;
}

export function BrandLogo({ className }: { className?: string }) {
  return (
    <Link href="/" className={cn("inline-flex items-center gap-2.5", className)}>
      <span className="flex size-9 items-center justify-center rounded-xl bg-primary text-primary-foreground shadow-sm">
        <Compass className="size-5 text-accent" />
      </span>
      <span className="text-lg font-bold tracking-tight text-foreground">
        Trip<span className="text-accent">Split</span>
      </span>
    </Link>
  );
}

export function ThemeToggle() {
  const { theme, toggleTheme } = useTheme();
  return (
    <Button
      type="button"
      variant="ghost"
      size="icon"
      onClick={toggleTheme}
      aria-label={theme === "dark" ? "Switch to light mode" : "Switch to dark mode"}
      className="size-10 rounded-xl"
    >
      {theme === "dark" ? (
        <Sun className="size-4 text-accent" />
      ) : (
        <Moon className="size-4 text-muted-foreground" />
      )}
    </Button>
  );
}

export function AppShell({
  activeTab,
  onTabChange,
  tripName,
  tripSubtitle,
  headerActions,
  banner,
  onQuickAddExpense,
  showQuickAdd = true,
  children,
}: AppShellProps) {
  const mobileItems = TRIP_NAV_ITEMS.filter((i) => i.mobileVisible);

  return (
    <div className="min-h-screen bg-background text-foreground flex flex-col md:flex-row">
      {/* Desktop Sidebar */}
      <aside className="no-print hidden md:flex md:w-64 md:flex-col md:fixed md:inset-y-0 border-r border-sidebar-border bg-sidebar">
        <div className="flex h-16 items-center justify-between px-5 border-b border-sidebar-border">
          <BrandLogo />
          <ThemeToggle />
        </div>

        {tripName && (
          <div className="px-4 py-4 border-b border-sidebar-border">
            <p className="text-xs font-medium uppercase tracking-wider text-muted-foreground">
              Active Trip
            </p>
            <h2 className="mt-0.5 truncate text-base font-semibold text-foreground">
              {tripName}
            </h2>
            {tripSubtitle && (
              <p className="mt-0.5 truncate text-xs text-muted-foreground">
                {tripSubtitle}
              </p>
            )}
          </div>
        )}

        <nav aria-label="Trip navigation" className="flex-1 space-y-1 p-3">
          {TRIP_NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const isActive = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => onTabChange(item.id)}
                aria-current={isActive ? "page" : undefined}
                className={cn(
                  "flex w-full min-h-11 items-center gap-3 rounded-xl px-3.5 py-2.5 text-sm font-medium transition-colors",
                  isActive
                    ? "bg-primary text-primary-foreground shadow-sm"
                    : "text-muted-foreground hover:bg-muted hover:text-foreground"
                )}
              >
                <Icon className="size-4 shrink-0" />
                <span>{item.label}</span>
              </button>
            );
          })}
        </nav>

        {showQuickAdd && onQuickAddExpense && (
          <div className="p-4 border-t border-sidebar-border">
            <Button
              type="button"
              onClick={onQuickAddExpense}
              className="w-full min-h-11 rounded-xl bg-accent text-accent-foreground hover:bg-accent/90 font-semibold shadow-sm"
            >
              <Plus className="size-4 mr-1.5" />
              Add Expense
            </Button>
          </div>
        )}
      </aside>

      {/* Main Content Area */}
      <div className="flex-1 flex flex-col md:pl-64 min-w-0">
        {/* Top Mobile/Context Header */}
        <header className="no-print sticky top-0 z-30 flex h-14 md:h-16 items-center justify-between gap-2 border-b border-border bg-card/90 backdrop-blur px-4 md:px-6">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="md:hidden">
              <BrandLogo />
            </div>
            {tripName && (
              <div className="hidden sm:flex md:hidden items-center gap-2 min-w-0">
                <span className="text-muted-foreground">/</span>
                <span className="truncate font-semibold text-sm">{tripName}</span>
              </div>
            )}
            <div className="hidden md:block min-w-0">
              <h1 className="text-base font-semibold truncate">
                {TRIP_NAV_ITEMS.find((i) => i.id === activeTab)?.label ?? "Trip"}
              </h1>
            </div>
          </div>

          <div className="flex items-center gap-1.5">
            {headerActions}
            <Button
              type="button"
              variant="ghost"
              size="icon"
              onClick={() => onTabChange("analysis")}
              aria-label="Analysis and Settlement"
              className={cn(
                "md:hidden size-10 rounded-xl",
                activeTab === "analysis" && "bg-primary/10 text-primary"
              )}
            >
              <PieChart className="size-4" />
            </Button>
            <Button
              type="button"
              variant="ghost"
              size="icon"
              onClick={() => onTabChange("settings")}
              aria-label="Trip Settings"
              className={cn(
                "md:hidden size-10 rounded-xl",
                activeTab === "settings" && "bg-primary/10 text-primary"
              )}
            >
              <Settings className="size-4" />
            </Button>
            <div className="md:hidden">
              <ThemeToggle />
            </div>
          </div>
        </header>

        {banner}

        <main className="flex-1 px-4 py-4 pb-24 md:px-6 md:py-6 md:pb-8 max-w-5xl w-full mx-auto">
          {children}
        </main>
      </div>

      {/* Floating + Add Expense on Mobile */}
      {showQuickAdd && onQuickAddExpense && (
        <Button
          type="button"
          onClick={onQuickAddExpense}
          aria-label="Add Expense"
          className="no-print md:hidden fixed right-4 bottom-20 z-40 size-14 rounded-full bg-accent text-accent-foreground hover:bg-accent/90 shadow-lg"
        >
          <Plus className="size-6" />
        </Button>
      )}

      {/* Mobile Bottom Tab Bar */}
      <nav
        aria-label="Mobile navigation"
        className="no-print md:hidden fixed bottom-0 inset-x-0 z-30 border-t border-border bg-card/95 backdrop-blur px-1 py-1 flex items-center justify-around"
      >
        {mobileItems.map((item) => {
          const Icon = item.icon;
          const isActive = activeTab === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => onTabChange(item.id)}
              aria-current={isActive ? "page" : undefined}
              className={cn(
                "flex flex-col items-center justify-center min-h-12 min-w-14 rounded-xl px-2 py-1 text-[11px] font-medium transition-colors",
                isActive
                  ? "text-primary dark:text-accent"
                  : "text-muted-foreground hover:text-foreground"
              )}
            >
              <Icon className={cn("size-5 mb-0.5", isActive && "stroke-[2.4]")} />
              <span>{item.label}</span>
            </button>
          );
        })}
      </nav>
    </div>
  );
}
