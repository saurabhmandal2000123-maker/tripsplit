"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { Loader2, Sparkles } from "lucide-react";
import { Button } from "@/components/ui/button";
import { apiFetch, ApiClientError } from "@/lib/client/api";
import { saveTripSession } from "@/lib/client/session";
import type { Member, Trip } from "@/lib/types";
import { toast } from "sonner";

export function TryDemoButton() {
  const router = useRouter();
  const [loading, setLoading] = React.useState(false);

  const handleDemo = async () => {
    setLoading(true);
    try {
      const res = await apiFetch<{
        trip: Trip;
        member: Member;
        token: string;
      }>("/api/demo", { method: "POST" });

      saveTripSession(res.trip, res.member, res.token);
      toast.success("Loaded a fresh Rajasthan Demo Trip as Aman (Admin)!");
      router.push(`/trip/${res.trip.id}`);
    } catch (err) {
      toast.error(
        err instanceof ApiClientError
          ? err.message
          : "Demo unavailable right now (check Supabase configuration)."
      );
    } finally {
      setLoading(false);
    }
  };

  return (
    <Button
      type="button"
      disabled={loading}
      onClick={handleDemo}
      className="min-h-12 rounded-xl bg-accent px-6 text-base font-semibold text-accent-foreground hover:bg-accent/90 shadow-sm"
    >
      {loading ? (
        <>
          <Loader2 className="size-4 mr-2 animate-spin" />
          Preparing demo...
        </>
      ) : (
        <>
          <Sparkles className="size-4 mr-2" />
          Try the live demo
        </>
      )}
    </Button>
  );
}
