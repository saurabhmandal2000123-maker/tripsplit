"use client";

import * as React from "react";
import { apiFetch } from "@/lib/client/api";
import type { ActivityLog } from "@/lib/types";
import { toast } from "sonner";

interface RevisionResponse {
  revision: number;
  status: string;
  latest_activity: Partial<ActivityLog> | null;
}

interface UseTripSyncOptions {
  tripId: string;
  currentRevision: number | undefined;
  myMemberId: string | undefined;
  enabled: boolean;
  onRevisionChanged: () => void;
}

export function useTripSync({
  tripId,
  currentRevision,
  myMemberId,
  enabled,
  onRevisionChanged,
}: UseTripSyncOptions) {
  const [isOnline, setIsOnline] = React.useState(true);
  const [lastSyncedAt, setLastSyncedAt] = React.useState<Date | null>(null);
  const lastRevisionRef = React.useRef<number | undefined>(currentRevision);
  const lastToastedActivityRef = React.useRef<string | null>(null);

  React.useEffect(() => {
    if (currentRevision !== undefined) {
      lastRevisionRef.current = currentRevision;
      setLastSyncedAt(new Date());
    }
  }, [currentRevision]);

  React.useEffect(() => {
    if (typeof window === "undefined") return;
    setIsOnline(navigator.onLine);
    const onOnline = () => setIsOnline(true);
    const onOffline = () => setIsOnline(false);
    window.addEventListener("online", onOnline);
    window.addEventListener("offline", onOffline);
    return () => {
      window.removeEventListener("online", onOnline);
      window.removeEventListener("offline", onOffline);
    };
  }, []);

  const checkRevision = React.useCallback(async () => {
    if (!enabled || !tripId) return;
    if (typeof document !== "undefined" && document.visibilityState === "hidden") {
      return;
    }
    if (typeof navigator !== "undefined" && !navigator.onLine) {
      return;
    }

    try {
      const res = await apiFetch<RevisionResponse>(
        `/api/trips/${tripId}/revision`,
        { tripId }
      );
      setLastSyncedAt(new Date());

      if (
        lastRevisionRef.current !== undefined &&
        res.revision > lastRevisionRef.current
      ) {
        lastRevisionRef.current = res.revision;
        onRevisionChanged();

        const act = res.latest_activity;
        if (
          act?.id &&
          act.id !== lastToastedActivityRef.current &&
          act.member_id !== myMemberId &&
          act.summary
        ) {
          lastToastedActivityRef.current = act.id;
          toast.info(`Updated just now · ${act.summary}`);
        }
      }
    } catch {
      // Transient polling errors fail silently; manual/query retries still work
    }
  }, [enabled, tripId, myMemberId, onRevisionChanged]);

  React.useEffect(() => {
    if (!enabled) return;

    const interval = setInterval(() => {
      void checkRevision();
    }, 4000);

    const handleVisibility = () => {
      if (document.visibilityState === "visible") {
        void checkRevision();
      }
    };
    const handleFocus = () => {
      void checkRevision();
    };

    document.addEventListener("visibilitychange", handleVisibility);
    window.addEventListener("focus", handleFocus);

    return () => {
      clearInterval(interval);
      document.removeEventListener("visibilitychange", handleVisibility);
      window.removeEventListener("focus", handleFocus);
    };
  }, [enabled, checkRevision]);

  return { isOnline, lastSyncedAt, checkNow: checkRevision };
}
