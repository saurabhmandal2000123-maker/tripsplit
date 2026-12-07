"use client";

import * as React from "react";
import { ChevronDown, ChevronUp, Loader2, Shield, Sparkles, Utensils, Compass, Clock } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { apiFetch } from "@/lib/client/api";
import type { StopSuggestionContent } from "@/lib/types";

interface StopSuggestionsPanelProps {
  tripId: string;
  stopId: string;
}

export function StopSuggestionsPanel({
  tripId,
  stopId,
}: StopSuggestionsPanelProps) {
  const [available, setAvailable] = React.useState<boolean | null>(null);
  const [content, setContent] = React.useState<StopSuggestionContent | null>(
    null
  );
  const [expanded, setExpanded] = React.useState(false);
  const [loading, setLoading] = React.useState(false);

  React.useEffect(() => {
    let active = true;
    apiFetch<{
      available: boolean;
      cached: boolean;
      content: StopSuggestionContent | null;
    }>(`/api/trips/${tripId}/stops/${stopId}/suggest`, { tripId })
      .then((res) => {
        if (!active) return;
        setAvailable(res.available);
        if (res.content) {
          setContent(res.content);
        }
      })
      .catch(() => {
        if (active) setAvailable(false);
      });
    return () => {
      active = false;
    };
  }, [tripId, stopId]);

  if (available === false) {
    return null;
  }

  const handleToggle = async () => {
    if (expanded) {
      setExpanded(false);
      return;
    }
    setExpanded(true);
    if (content) return;

    setLoading(true);
    try {
      const res = await apiFetch<{
        available: boolean;
        content: StopSuggestionContent | null;
      }>(`/api/trips/${tripId}/stops/${stopId}/suggest`, {
        method: "POST",
        tripId,
      });
      if (!res.available || !res.content) {
        setAvailable(false);
        setExpanded(false);
        return;
      }
      setContent(res.content);
    } catch {
      setAvailable(false);
      setExpanded(false);
    } finally {
      setLoading(false);
    }
  };

  if (available === null) {
    return null;
  }

  return (
    <div className="pt-2 border-t border-border/70">
      <Button
        type="button"
        variant="ghost"
        size="sm"
        onClick={handleToggle}
        className="h-8 px-2 text-xs font-medium text-primary dark:text-accent hover:bg-primary/5"
      >
        <Sparkles className="size-3.5 mr-1.5 text-accent" />
        {content ? "AI Stop Tips" : "Get AI Stop Tips"}
        {expanded ? (
          <ChevronUp className="size-3.5 ml-1" />
        ) : (
          <ChevronDown className="size-3.5 ml-1" />
        )}
      </Button>

      {expanded && (
        <div className="mt-2 rounded-xl bg-muted/40 p-3 space-y-2.5 text-xs">
          {loading ? (
            <div className="flex items-center gap-2 text-muted-foreground py-2">
              <Loader2 className="size-3.5 animate-spin" />
              Fetching curated stop tips...
            </div>
          ) : content ? (
            <>
              <div className="flex items-center justify-between gap-2">
                <Badge variant="outline" className="text-[10px]">
                  AI suggestion — verify locally
                </Badge>
              </div>

              <div className="grid gap-2.5 sm:grid-cols-2">
                <div className="space-y-1">
                  <p className="font-semibold flex items-center gap-1 text-foreground">
                    <Compass className="size-3.5 text-primary dark:text-accent" />
                    Places to visit
                  </p>
                  <ul className="space-y-1 text-muted-foreground">
                    {content.places.map((p) => (
                      <li key={p.name}>
                        <strong className="text-foreground">{p.name}:</strong>{" "}
                        {p.description}
                      </li>
                    ))}
                  </ul>
                </div>

                <div className="space-y-1">
                  <p className="font-semibold flex items-center gap-1 text-foreground">
                    <Utensils className="size-3.5 text-accent" />
                    Local food
                  </p>
                  <ul className="space-y-1 text-muted-foreground">
                    {content.local_food.map((f) => (
                      <li key={f.name}>
                        <strong className="text-foreground">{f.name}:</strong>{" "}
                        {f.description}
                      </li>
                    ))}
                  </ul>
                </div>
              </div>

              <div className="flex flex-col sm:flex-row gap-2 pt-1 border-t border-border/60 text-muted-foreground">
                <p className="flex-1 flex items-start gap-1">
                  <Clock className="size-3.5 shrink-0 mt-0.5 text-primary dark:text-accent" />
                  <span>
                    <strong className="text-foreground">Best time:</strong>{" "}
                    {content.best_time}
                  </span>
                </p>
                <p className="flex-1 flex items-start gap-1">
                  <Shield className="size-3.5 shrink-0 mt-0.5 text-warning" />
                  <span>
                    <strong className="text-foreground">Safety:</strong>{" "}
                    {content.safety_tip}
                  </span>
                </p>
              </div>
            </>
          ) : null}
        </div>
      )}
    </div>
  );
}
