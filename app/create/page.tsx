"use client";

import * as React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { format } from "date-fns";
import { ArrowLeft, Calendar, Loader2, MapPin, Sparkles } from "lucide-react";
import { BrandLogo, ThemeToggle } from "@/components/layout/app-shell";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { ShareTripDialog } from "@/components/trip/share-trip-dialog";
import { apiFetch, ApiClientError } from "@/lib/client/api";
import { saveTripSession } from "@/lib/client/session";
import type { Member, Trip } from "@/lib/types";
import { toast } from "sonner";

const CURRENCIES = [
  { code: "INR", label: "INR (₹) — Indian Rupee" },
  { code: "USD", label: "USD ($) — US Dollar" },
  { code: "EUR", label: "EUR (€) — Euro" },
  { code: "GBP", label: "GBP (£) — British Pound" },
  { code: "JPY", label: "JPY (¥) — Japanese Yen" },
  { code: "AED", label: "AED — UAE Dirham" },
  { code: "SGD", label: "SGD — Singapore Dollar" },
  { code: "THB", label: "THB — Thai Baht" },
];

export default function CreateTripPage() {
  const router = useRouter();
  const today = React.useMemo(() => format(new Date(), "yyyy-MM-dd"), []);
  const nextWeek = React.useMemo(() => {
    const d = new Date();
    d.setDate(d.getDate() + 5);
    return format(d, "yyyy-MM-dd");
  }, []);

  const [name, setName] = React.useState("");
  const [originName, setOriginName] = React.useState("");
  const [destinationName, setDestinationName] = React.useState("");
  const [startDate, setStartDate] = React.useState(today);
  const [endDate, setEndDate] = React.useState(nextWeek);
  const [currency, setCurrency] = React.useState("INR");
  const [creatorName, setCreatorName] = React.useState("");
  const [upiId, setUpiId] = React.useState("");
  const [submitting, setSubmitting] = React.useState(false);
  const [errorMsg, setErrorMsg] = React.useState<string | null>(null);

  const [createdResult, setCreatedResult] = React.useState<{
    trip: Trip;
    member: Member;
  } | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setSubmitting(true);

    try {
      const tz =
        Intl.DateTimeFormat().resolvedOptions().timeZone || "Asia/Kolkata";
      const res = await apiFetch<{
        trip: Trip;
        member: Member;
        token: string;
      }>("/api/trips", {
        method: "POST",
        body: JSON.stringify({
          name,
          origin_name: originName,
          destination_name: destinationName,
          start_date: startDate,
          end_date: endDate,
          base_currency: currency,
          timezone: tz,
          creator_name: creatorName,
          creator_upi_id: upiId.trim() || null,
        }),
      });

      saveTripSession(res.trip, res.member, res.token);
      toast.success(`Created "${res.trip.name}"!`);
      setCreatedResult({ trip: res.trip, member: res.member });
    } catch (err) {
      const msg =
        err instanceof ApiClientError
          ? err.message
          : "Unable to create trip. Please try again.";
      setErrorMsg(msg);
      toast.error(msg);
    } finally {
      setSubmitting(false);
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

      <main className="flex-1 max-w-2xl w-full mx-auto px-4 py-8">
        <Card className="rounded-2xl shadow-sm">
          <CardHeader>
            <CardTitle className="text-2xl flex items-center gap-2">
              <Sparkles className="size-5 text-accent" />
              Create a new group trip
            </CardTitle>
            <CardDescription>
              Set your origin, destination, and dates. You&apos;ll become the
              trip admin and get an instant invite link for friends.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <form onSubmit={handleSubmit} className="space-y-5">
              {errorMsg && (
                <div
                  role="alert"
                  className="rounded-xl border border-destructive/40 bg-destructive/10 px-4 py-3 text-sm text-destructive"
                >
                  {errorMsg}
                </div>
              )}

              <div className="space-y-2">
                <Label htmlFor="trip-name">Trip name</Label>
                <Input
                  id="trip-name"
                  required
                  maxLength={120}
                  placeholder="e.g. Rajasthan Winter Roadtrip"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  className="min-h-11 rounded-xl"
                />
              </div>

              <div className="grid gap-4 sm:grid-cols-2">
                <div className="space-y-2">
                  <Label htmlFor="origin-name" className="flex items-center gap-1.5">
                    <MapPin className="size-3.5 text-primary dark:text-accent" />
                    Origin
                  </Label>
                  <Input
                    id="origin-name"
                    required
                    maxLength={120}
                    placeholder="e.g. Delhi"
                    value={originName}
                    onChange={(e) => setOriginName(e.target.value)}
                    className="min-h-11 rounded-xl"
                  />
                </div>
                <div className="space-y-2">
                  <Label htmlFor="destination-name" className="flex items-center gap-1.5">
                    <MapPin className="size-3.5 text-accent" />
                    Destination
                  </Label>
                  <Input
                    id="destination-name"
                    required
                    maxLength={120}
                    placeholder="e.g. Udaipur"
                    value={destinationName}
                    onChange={(e) => setDestinationName(e.target.value)}
                    className="min-h-11 rounded-xl"
                  />
                </div>
              </div>

              <div className="grid gap-4 sm:grid-cols-2">
                <div className="space-y-2">
                  <Label htmlFor="start-date" className="flex items-center gap-1.5">
                    <Calendar className="size-3.5 text-muted-foreground" />
                    Start date
                  </Label>
                  <Input
                    id="start-date"
                    type="date"
                    required
                    value={startDate}
                    onChange={(e) => setStartDate(e.target.value)}
                    className="min-h-11 rounded-xl"
                  />
                </div>
                <div className="space-y-2">
                  <Label htmlFor="end-date" className="flex items-center gap-1.5">
                    <Calendar className="size-3.5 text-muted-foreground" />
                    End date
                  </Label>
                  <Input
                    id="end-date"
                    type="date"
                    required
                    min={startDate}
                    value={endDate}
                    onChange={(e) => setEndDate(e.target.value)}
                    className="min-h-11 rounded-xl"
                  />
                </div>
              </div>

              <div className="grid gap-4 sm:grid-cols-2">
                <div className="space-y-2">
                  <Label htmlFor="base-currency">Base currency</Label>
                  <select
                    id="base-currency"
                    value={currency}
                    onChange={(e) => setCurrency(e.target.value)}
                    className="flex min-h-11 w-full rounded-xl border border-input bg-background px-3 py-2 text-sm ring-offset-background focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                  >
                    {CURRENCIES.map((c) => (
                      <option key={c.code} value={c.code}>
                        {c.label}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="space-y-2">
                  <Label htmlFor="creator-name">Your display name</Label>
                  <Input
                    id="creator-name"
                    required
                    maxLength={60}
                    placeholder="e.g. Aman"
                    value={creatorName}
                    onChange={(e) => setCreatorName(e.target.value)}
                    className="min-h-11 rounded-xl"
                  />
                </div>
              </div>

              {currency === "INR" && (
                <div className="space-y-2">
                  <Label htmlFor="creator-upi">
                    Your UPI ID <span className="text-muted-foreground font-normal">(optional, for settlement links)</span>
                  </Label>
                  <Input
                    id="creator-upi"
                    maxLength={100}
                    placeholder="e.g. aman@okaxis"
                    value={upiId}
                    onChange={(e) => setUpiId(e.target.value)}
                    className="min-h-11 rounded-xl"
                  />
                </div>
              )}

              <Button
                type="submit"
                disabled={submitting}
                className="w-full min-h-12 rounded-xl bg-primary text-primary-foreground text-base font-semibold"
              >
                {submitting ? (
                  <>
                    <Loader2 className="size-4 mr-2 animate-spin" />
                    Creating trip...
                  </>
                ) : (
                  "Create Trip & Get Invite Link"
                )}
              </Button>
            </form>
          </CardContent>
        </Card>
      </main>

      {createdResult && (
        <ShareTripDialog
          open={Boolean(createdResult)}
          onOpenChange={(open) => {
            if (!open) {
              router.push(`/trip/${createdResult.trip.id}`);
            }
          }}
          tripName={createdResult.trip.name}
          joinCode={createdResult.trip.join_code}
          onContinueToTrip={() => router.push(`/trip/${createdResult.trip.id}`)}
        />
      )}
    </div>
  );
}
