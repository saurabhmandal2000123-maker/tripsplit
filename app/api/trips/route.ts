import { fromZonedTime, formatInTimeZone } from "date-fns-tz";
import { apiError, apiOk, fromZodError } from "@/lib/api-response";
import {
  generateJoinCode,
  generateSecretToken,
  hashToken,
  pickMemberColor,
} from "@/lib/auth";
import { checkRateLimit, getClientIp } from "@/lib/rate-limit";
import { getSupabaseAdmin, MissingSupabaseConfigError } from "@/lib/supabase/server";
import { createTripSchema } from "@/lib/validators";
import type { Member, Stop, Trip } from "@/lib/types";

export async function POST(req: Request) {
  const ip = getClientIp(req);
  const rl = checkRateLimit(`create-trip:${ip}`, 20, 60_000);
  if (!rl.allowed) {
    return apiError(
      "RATE_LIMITED",
      "Too many trip creation requests. Please wait a moment.",
      429,
      { retry_after: rl.retryAfterSeconds }
    );
  }

  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return apiError("INVALID_JSON", "Request body must be valid JSON", 400);
  }

  const parsed = createTripSchema.safeParse(body);
  if (!parsed.success) {
    return fromZodError(parsed.error);
  }

  const input = parsed.data;

  try {
    const supabase = getSupabaseAdmin();

    // Generate a unique 6-character unambiguous join code
    let joinCode = generateJoinCode();
    for (let attempt = 0; attempt < 5; attempt += 1) {
      const { data: existing } = await supabase
        .from("trips")
        .select("id")
        .eq("join_code", joinCode)
        .maybeSingle();
      if (!existing) break;
      joinCode = generateJoinCode();
    }

    const { data: trip, error: tripErr } = await supabase
      .from("trips")
      .insert({
        name: input.name,
        origin_name: input.origin_name,
        destination_name: input.destination_name,
        start_date: input.start_date,
        end_date: input.end_date,
        base_currency: input.base_currency,
        join_code: joinCode,
        timezone: input.timezone,
        status: "active",
        revision: 1,
      })
      .select("*")
      .single<Trip>();

    if (tripErr || !trip) {
      return apiError("DB_ERROR", tripErr?.message ?? "Failed to create trip", 500);
    }

    const now = new Date();
    const todayInTz = formatInTimeZone(now, input.timezone, "yyyy-MM-dd");
    const creatorJoinedAt =
      input.start_date < todayInTz
        ? fromZonedTime(`${input.start_date}T00:00:00`, input.timezone).toISOString()
        : now.toISOString();

    const rawToken = generateSecretToken();
    const tokenHash = hashToken(rawToken);

    const { data: member, error: memberErr } = await supabase
      .from("members")
      .insert({
        trip_id: trip.id,
        name: input.creator_name,
        role: "admin",
        token_hash: tokenHash,
        joined_at: creatorJoinedAt,
        upi_id: input.creator_upi_id ?? null,
        color: pickMemberColor(0),
      })
      .select(
        "id, trip_id, name, role, joined_at, left_at, upi_id, color, created_at"
      )
      .single<Member>();

    if (memberErr || !member) {
      await supabase.from("trips").delete().eq("id", trip.id);
      return apiError(
        "DB_ERROR",
        memberErr?.message ?? "Failed to create admin member",
        500
      );
    }

    const { data: stops, error: stopsErr } = await supabase
      .from("stops")
      .insert([
        {
          trip_id: trip.id,
          kind: "origin",
          name: input.origin_name,
          lat: input.origin_lat ?? null,
          lng: input.origin_lng ?? null,
          position: 1000,
          mode_to_next: "car",
          notes: "",
          updated_by: member.id,
        },
        {
          trip_id: trip.id,
          kind: "destination",
          name: input.destination_name,
          lat: input.destination_lat ?? null,
          lng: input.destination_lng ?? null,
          position: 2000,
          mode_to_next: null,
          notes: "",
          updated_by: member.id,
        },
      ])
      .select("*")
      .returns<Stop[]>();

    if (stopsErr) {
      await supabase.from("trips").delete().eq("id", trip.id);
      return apiError("DB_ERROR", stopsErr.message, 500);
    }

    await supabase.from("activity_log").insert({
      trip_id: trip.id,
      member_id: member.id,
      action: "trip_created",
      summary: `${member.name} created trip "${trip.name}"`,
      payload: { join_code: trip.join_code },
    });

    return apiOk(
      {
        trip: { ...trip, revision: Number(trip.revision) },
        member,
        stops: stops ?? [],
        token: rawToken,
        join_path: `/join/${trip.join_code}`,
      },
      201
    );
  } catch (err) {
    if (err instanceof MissingSupabaseConfigError) {
      return apiError("CONFIG_MISSING", err.message, 503);
    }
    return apiError(
      "INTERNAL_ERROR",
      err instanceof Error ? err.message : "Failed to create trip",
      500
    );
  }
}
