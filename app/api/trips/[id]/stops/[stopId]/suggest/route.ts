import { z } from "zod";
import { apiError, apiOk } from "@/lib/api-response";
import { authenticateTripMember } from "@/lib/auth";
import { checkRateLimit, getClientIp } from "@/lib/rate-limit";
import { getSupabaseAdmin, MissingSupabaseConfigError } from "@/lib/supabase/server";
import type { Stop, StopSuggestion, StopSuggestionContent } from "@/lib/types";

type RouteContext = { params: Promise<{ id: string; stopId: string }> };

const suggestionContentSchema = z.object({
  places: z
    .array(
      z.object({
        name: z.string().min(1).max(80),
        description: z.string().min(1).max(200),
      })
    )
    .min(1)
    .max(5),
  local_food: z
    .array(
      z.object({
        name: z.string().min(1).max(80),
        description: z.string().min(1).max(200),
      })
    )
    .min(1)
    .max(5),
  best_time: z.string().min(1).max(200),
  safety_tip: z.string().min(1).max(240),
});

export async function GET(req: Request, context: RouteContext) {
  const { id: tripId, stopId } = await context.params;
  try {
    const auth = await authenticateTripMember(req, tripId);
    if (!auth.ok) return auth.response;

    const supabase = getSupabaseAdmin();
    const { data: cached } = await supabase
      .from("stop_suggestions")
      .select("*")
      .eq("stop_id", stopId)
      .maybeSingle<StopSuggestion>();

    return apiOk({
      available: Boolean(process.env.GEMINI_API_KEY) || Boolean(cached),
      cached: Boolean(cached),
      content: cached?.content ?? null,
    });
  } catch (err) {
    if (err instanceof MissingSupabaseConfigError) {
      return apiError("CONFIG_MISSING", err.message, 503);
    }
    return apiOk({ available: false, cached: false, content: null });
  }
}

export async function POST(req: Request, context: RouteContext) {
  const { id: tripId, stopId } = await context.params;
  const ip = getClientIp(req);
  const rl = checkRateLimit(`suggest:${ip}`, 12, 60_000);
  if (!rl.allowed) {
    return apiError(
      "RATE_LIMITED",
      "Suggestion rate limit reached. Please try again in a minute.",
      429,
      { retry_after: rl.retryAfterSeconds }
    );
  }

  try {
    const auth = await authenticateTripMember(req, tripId);
    if (!auth.ok) return auth.response;

    const supabase = getSupabaseAdmin();

    // 1. Return cached suggestion if present
    const { data: cached } = await supabase
      .from("stop_suggestions")
      .select("*")
      .eq("stop_id", stopId)
      .maybeSingle<StopSuggestion>();

    if (cached) {
      return apiOk({
        available: true,
        cached: true,
        content: cached.content,
      });
    }

    const apiKey = process.env.GEMINI_API_KEY;
    if (!apiKey) {
      return apiOk({ available: false, cached: false, content: null });
    }

    const { data: stop } = await supabase
      .from("stops")
      .select("*")
      .eq("id", stopId)
      .eq("trip_id", tripId)
      .maybeSingle<Stop>();

    if (!stop) {
      return apiError("STOP_NOT_FOUND", "Stop not found", 404);
    }

    const prompt = `You are a concise group travel assistant. Provide practical travel tips for "${stop.name}" (part of trip "${auth.trip.name}", ${auth.trip.start_date} to ${auth.trip.end_date}). Do NOT mention prices, currencies, or budgets. Keep each description under 120 characters.`;

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 8000);

    const geminiRes = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent?key=${encodeURIComponent(
        apiKey
      )}`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        signal: controller.signal,
        body: JSON.stringify({
          contents: [{ parts: [{ text: prompt }] }],
          generationConfig: {
            responseMimeType: "application/json",
            responseSchema: {
              type: "OBJECT",
              properties: {
                places: {
                  type: "ARRAY",
                  items: {
                    type: "OBJECT",
                    properties: {
                      name: { type: "STRING" },
                      description: { type: "STRING" },
                    },
                    required: ["name", "description"],
                  },
                },
                local_food: {
                  type: "ARRAY",
                  items: {
                    type: "OBJECT",
                    properties: {
                      name: { type: "STRING" },
                      description: { type: "STRING" },
                    },
                    required: ["name", "description"],
                  },
                },
                best_time: { type: "STRING" },
                safety_tip: { type: "STRING" },
              },
              required: ["places", "local_food", "best_time", "safety_tip"],
            },
          },
        }),
      }
    );
    clearTimeout(timer);

    if (!geminiRes.ok) {
      return apiOk({ available: false, cached: false, content: null });
    }

    const geminiJson = (await geminiRes.json()) as {
      candidates?: Array<{
        content?: { parts?: Array<{ text?: string }> };
      }>;
    };

    const rawText = geminiJson.candidates?.[0]?.content?.parts?.[0]?.text;
    if (!rawText) {
      return apiOk({ available: false, cached: false, content: null });
    }

    const parsedJson = JSON.parse(rawText) as unknown;
    const validated = suggestionContentSchema.safeParse(parsedJson);
    if (!validated.success) {
      return apiOk({ available: false, cached: false, content: null });
    }

    const content: StopSuggestionContent = validated.data;

    await supabase.from("stop_suggestions").upsert({
      stop_id: stopId,
      content,
    });

    return apiOk({
      available: true,
      cached: false,
      content,
    });
  } catch {
    // Graceful degradation on network/quota errors
    return apiOk({ available: false, cached: false, content: null });
  }
}
