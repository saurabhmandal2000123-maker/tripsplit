"use client";

import * as React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowLeft, Check, Loader2, ShieldAlert, UserCheck, Users } from "lucide-react";
import { BrandLogo, ThemeToggle } from "@/components/layout/app-shell";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { apiFetch, ApiClientError } from "@/lib/client/api";
import { saveTripSession } from "@/lib/client/session";
import type { Member, Trip } from "@/lib/types";
import { toast } from "sonner";

interface JoinTripPreview {
  trip: Pick<
    Trip,
    | "id"
    | "name"
    | "origin_name"
    | "destination_name"
    | "start_date"
    | "end_date"
    | "base_currency"
    | "join_code"
    | "status"
  >;
  members: Member[];
}

export function JoinTripForm({ initialCode = "" }: { initialCode?: string }) {
  const router = useRouter();
  const [code, setCode] = React.useState(initialCode.toUpperCase());
  const [preview, setPreview] = React.useState<JoinTripPreview | null>(null);
  const [lookupLoading, setLookupLoading] = React.useState(false);
  const [lookupError, setLookupError] = React.useState<string | null>(null);

  const [mode, setMode] = React.useState<"new" | "existing">("new");
  const [displayName, setDisplayName] = React.useState("");
  const [upiId, setUpiId] = React.useState("");
  const [selectedMemberId, setSelectedMemberId] = React.useState<string>("");
  const [joining, setJoining] = React.useState(false);

  const lookupTrip = React.useCallback(async (targetCode: string) => {
    const clean = targetCode.trim().toUpperCase();
    if (clean.length < 4) return;
    setLookupLoading(true);
    setLookupError(null);
    try {
      const data = await apiFetch<JoinTripPreview>(
        `/api/trips/join?code=${encodeURIComponent(clean)}`
      );
      setPreview(data);
      if (data.trip.status === "closed" && data.members.length > 0) {
        setMode("existing");
      }
    } catch (err) {
      setPreview(null);
      setLookupError(
        err instanceof ApiClientError ? err.message : "Could not find trip"
      );
    } finally {
      setLookupLoading(false);
    }
  }, []);

  React.useEffect(() => {
    if (initialCode && initialCode.trim().length >= 4) {
      void lookupTrip(initialCode);
    }
  }, [initialCode, lookupTrip]);

  const handleJoin = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!preview) {
      await lookupTrip(code);
      return;
    }

    if (mode === "existing" && !selectedMemberId) {
      toast.error("Please select your name from the member list");
      return;
    }

    setJoining(true);
    try {
      const res = await apiFetch<{
        trip: Trip;
        member: Member;
        token: string;
        recovered: boolean;
      }>("/api/trips/join", {
        method: "POST",
        body: JSON.stringify({
          join_code: preview.trip.join_code,
          ...(mode === "existing"
            ? { existing_member_id: selectedMemberId }
            : { name: displayName, upi_id: upiId.trim() || null }),
        }),
      });

      saveTripSession(res.trip, res.member, res.token);
      toast.success(
        res.recovered
          ? `Welcome back, ${res.member.name}!`
          : `Joined "${res.trip.name}" as ${res.member.name}`
      );
      router.push(`/trip/${res.trip.id}`);
    } catch (err) {
      toast.error(
        err instanceof ApiClientError ? err.message : "Failed to join trip"
      );
    } finally {
      setJoining(false);
    }
  };

  return (
    <div className="min-h-screen bg-background text-foreground flex flex-col">
      <header className="border-b border-border bg-card/80 backdrop-blur sticky top-0 z-30">
        <div className="max-w-3xl mx-auto px-4 h-16 flex items-center justify-between">
          <div className="flex items-center gap-3">
            <Link
              href="/"
              aria-label="Back to home"
              className="inline-flex size-10 items-center justify-center rounded-xl hover:bg-muted transition-colors"
            >
              <ArrowLeft className="size-4" />
            </Link>
            <BrandLogo />
          </div>
          <ThemeToggle />
        </div>
      </header>

      <main className="flex-1 max-w-lg w-full mx-auto px-4 py-8">
        <Card className="rounded-2xl shadow-sm">
          <CardHeader>
            <CardTitle className="text-2xl flex items-center gap-2">
              <Users className="size-5 text-accent" />
              Join a group trip
            </CardTitle>
            <CardDescription>
              Enter the 6-character trip code shared by your group.
            </CardDescription>
          </CardHeader>

          <CardContent className="space-y-5">
            <div className="space-y-2">
              <Label htmlFor="join-code">Trip join code</Label>
              <div className="flex gap-2">
                <Input
                  id="join-code"
                  value={code}
                  maxLength={12}
                  placeholder="e.g. K7M9P2"
                  onChange={(e) => setCode(e.target.value.toUpperCase())}
                  className="min-h-11 rounded-xl font-mono text-lg tracking-widest uppercase"
                />
                <Button
                  type="button"
                  variant="secondary"
                  disabled={lookupLoading || code.trim().length < 4}
                  onClick={() => lookupTrip(code)}
                  className="min-h-11 rounded-xl px-4"
                >
                  {lookupLoading ? (
                    <Loader2 className="size-4 animate-spin" />
                  ) : (
                    "Find"
                  )}
                </Button>
              </div>
              {lookupError && (
                <p role="alert" className="text-xs text-destructive font-medium">
                  {lookupError}
                </p>
              )}
            </div>

            {preview && (
              <form onSubmit={handleJoin} className="space-y-5 pt-2 border-t border-border">
                <div className="rounded-xl bg-muted/50 p-4 space-y-1">
                  <div className="flex items-center justify-between gap-2">
                    <h3 className="font-semibold text-base">{preview.trip.name}</h3>
                    <Badge variant={preview.trip.status === "closed" ? "secondary" : "default"}>
                      {preview.trip.status}
                    </Badge>
                  </div>
                  <p className="text-xs text-muted-foreground">
                    {preview.trip.origin_name} → {preview.trip.destination_name} ·{" "}
                    {preview.trip.start_date} to {preview.trip.end_date} ·{" "}
                    {preview.trip.base_currency}
                  </p>
                  <p className="text-xs text-muted-foreground">
                    {preview.members.length} member
                    {preview.members.length === 1 ? "" : "s"} currently in trip
                  </p>
                </div>

                {preview.members.length > 0 && (
                  <div className="grid grid-cols-2 gap-2">
                    <button
                      type="button"
                      disabled={preview.trip.status === "closed"}
                      onClick={() => setMode("new")}
                      className={`min-h-11 rounded-xl border px-3 py-2 text-xs font-semibold transition-colors ${
                        mode === "new"
                          ? "border-primary bg-primary/10 text-primary dark:text-accent dark:border-accent"
                          : "border-border text-muted-foreground hover:bg-muted"
                      } disabled:opacity-50`}
                    >
                      I&apos;m new to this trip
                    </button>
                    <button
                      type="button"
                      onClick={() => setMode("existing")}
                      className={`min-h-11 rounded-xl border px-3 py-2 text-xs font-semibold transition-colors ${
                        mode === "existing"
                          ? "border-primary bg-primary/10 text-primary dark:text-accent dark:border-accent"
                          : "border-border text-muted-foreground hover:bg-muted"
                      }`}
                    >
                      I&apos;m already in this trip
                    </button>
                  </div>
                )}

                {mode === "new" ? (
                  <div className="space-y-4">
                    <div className="space-y-2">
                      <Label htmlFor="member-name">Your display name</Label>
                      <Input
                        id="member-name"
                        required
                        maxLength={60}
                        placeholder="e.g. Neha"
                        value={displayName}
                        onChange={(e) => setDisplayName(e.target.value)}
                        className="min-h-11 rounded-xl"
                      />
                      <p className="text-xs text-muted-foreground">
                        Your join date is recorded automatically so you aren&apos;t
                        charged for earlier expenses.
                      </p>
                    </div>
                    {preview.trip.base_currency === "INR" && (
                      <div className="space-y-2">
                        <Label htmlFor="member-upi">
                          UPI ID <span className="text-muted-foreground font-normal">(optional)</span>
                        </Label>
                        <Input
                          id="member-upi"
                          maxLength={100}
                          placeholder="e.g. neha@oksbi"
                          value={upiId}
                          onChange={(e) => setUpiId(e.target.value)}
                          className="min-h-11 rounded-xl"
                        />
                      </div>
                    )}
                  </div>
                ) : (
                  <div className="space-y-3">
                    <Label>Pick your existing profile</Label>
                    <div className="space-y-2 max-h-56 overflow-y-auto pr-1">
                      {preview.members.map((m) => {
                        const selected = selectedMemberId === m.id;
                        return (
                          <button
                            key={m.id}
                            type="button"
                            onClick={() => setSelectedMemberId(m.id)}
                            className={`w-full min-h-11 flex items-center justify-between rounded-xl border px-3.5 py-2 text-left transition-colors ${
                              selected
                                ? "border-primary bg-primary/10"
                                : "border-border hover:bg-muted/60"
                            }`}
                          >
                            <div className="flex items-center gap-2.5">
                              <span
                                className="size-7 rounded-full flex items-center justify-center text-xs font-bold text-white"
                                style={{ backgroundColor: m.color }}
                              >
                                {m.name.slice(0, 1).toUpperCase()}
                              </span>
                              <div>
                                <p className="text-sm font-medium">{m.name}</p>
                                <p className="text-[11px] text-muted-foreground">
                                  {m.role === "admin" ? "Admin" : "Member"}
                                  {m.left_at ? " · Left" : ""}
                                </p>
                              </div>
                            </div>
                            {selected && <Check className="size-4 text-primary dark:text-accent" />}
                          </button>
                        );
                      })}
                    </div>
                    <p className="flex items-start gap-2 rounded-xl bg-muted/60 p-3 text-xs text-muted-foreground">
                      <ShieldAlert className="size-4 shrink-0 text-warning mt-0.5" />
                      <span>
                        Switching to an existing member issues a new session token
                        for this browser (friend-group trust model).
                      </span>
                    </p>
                  </div>
                )}

                <Button
                  type="submit"
                  disabled={joining}
                  className="w-full min-h-12 rounded-xl bg-primary text-primary-foreground text-base font-semibold"
                >
                  {joining ? (
                    <>
                      <Loader2 className="size-4 mr-2 animate-spin" />
                      Opening trip...
                    </>
                  ) : mode === "existing" ? (
                    <>
                      <UserCheck className="size-4 mr-2" />
                      Continue as Selected Member
                    </>
                  ) : (
                    "Join Trip"
                  )}
                </Button>
              </form>
            )}
          </CardContent>
        </Card>
      </main>
    </div>
  );
}
