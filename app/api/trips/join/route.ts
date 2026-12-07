import { apiError, apiOk, fromZodError } from "@/lib/api-response";
import {
  generateSecretToken,
  hashToken,
  pickMemberColor,
} from "@/lib/auth";
import { bumpTripRevision, SAFE_MEMBER_COLUMNS } from "@/lib/db/trips";
import { checkRateLimit, getClientIp } from "@/lib/rate-limit";
import { getSupabaseAdmin, MissingSupabaseConfigError } from "@/lib/supabase/server";
import { joinTripSchema } from "@/lib/validators";
import type { Member, Trip } from "@/lib/types";

export async function GET(req: Request) {
  const { searchParams } = new URL(req.url);
  const code = searchParams.get("code")?.trim().toUpperCase();

  if (!code || code.length < 4) {
    return apiError("VALIDATION_ERROR", "Valid join code is required", 400);
  }

  try {
    const supabase = getSupabaseAdmin();
    const { data: trip, error: tripErr } = await supabase
      .from("trips")
      .select(
        "id, name, origin_name, destination_name, start_date, end_date, base_currency, join_code, timezone, status"
      )
      .eq("join_code", code)
      .maybeSingle<Partial<Trip>>();

    if (tripErr) {
      return apiError("DB_ERROR", tripErr.message, 500);
    }

    if (!trip) {
      return apiError(
        "TRIP_NOT_FOUND",
        `No trip found with join code "${code}"`,
        404
      );
    }

    const { data: members, error: memErr } = await supabase
      .from("members")
      .select(SAFE_MEMBER_COLUMNS)
      .eq("trip_id", trip.id!)
      .order("joined_at", { ascending: true })
      .returns<Member[]>();

    if (memErr) {
      return apiError("DB_ERROR", memErr.message, 500);
    }

    return apiOk({
      trip,
      members: members ?? [],
    });
  } catch (err) {
    if (err instanceof MissingSupabaseConfigError) {
      return apiError("CONFIG_MISSING", err.message, 503);
    }
    return apiError(
      "INTERNAL_ERROR",
      err instanceof Error ? err.message : "Failed to look up trip",
      500
    );
  }
}

export async function POST(req: Request) {
  const ip = getClientIp(req);
  const rl = checkRateLimit(`join-trip:${ip}`, 30, 60_000);
  if (!rl.allowed) {
    return apiError(
      "RATE_LIMITED",
      "Too many join attempts. Please wait a moment.",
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

  const parsed = joinTripSchema.safeParse(body);
  if (!parsed.success) {
    return fromZodError(parsed.error);
  }

  const input = parsed.data;

  try {
    const supabase = getSupabaseAdmin();
    const { data: trip, error: tripErr } = await supabase
      .from("trips")
      .select("*")
      .eq("join_code", input.join_code)
      .maybeSingle<Trip>();

    if (tripErr) {
      return apiError("DB_ERROR", tripErr.message, 500);
    }

    if (!trip) {
      return apiError(
        "TRIP_NOT_FOUND",
        `No trip found with join code "${input.join_code}"`,
        404
      );
    }

    const rawToken = generateSecretToken();
    const tokenHash = hashToken(rawToken);

    // Returning user on a new device: "I'm already in this trip"
    if (input.existing_member_id) {
      const { data: existing, error: exErr } = await supabase
        .from("members")
        .update({ token_hash: tokenHash })
        .eq("id", input.existing_member_id)
        .eq("trip_id", trip.id)
        .select(SAFE_MEMBER_COLUMNS)
        .maybeSingle<Member>();

      if (exErr) {
        return apiError("DB_ERROR", exErr.message, 500);
      }
      if (!existing) {
        return apiError(
          "MEMBER_NOT_FOUND",
          "Selected member does not belong to this trip",
          404
        );
      }

      return apiOk({
        trip: { ...trip, revision: Number(trip.revision) },
        member: existing,
        token: rawToken,
        recovered: true,
      });
    }

    if (trip.status === "closed") {
      return apiError(
        "TRIP_CLOSED",
        "This trip is closed and no longer accepts new members.",
        409
      );
    }

    const { count } = await supabase
      .from("members")
      .select("id", { count: "exact", head: true })
      .eq("trip_id", trip.id);

    const { data: member, error: insertErr } = await supabase
      .from("members")
      .insert({
        trip_id: trip.id,
        name: input.name!,
        role: "member",
        token_hash: tokenHash,
        joined_at: new Date().toISOString(),
        upi_id: input.upi_id ?? null,
        color: pickMemberColor(count ?? 1),
      })
      .select(SAFE_MEMBER_COLUMNS)
      .single<Member>();

    if (insertErr || !member) {
      return apiError(
        "DB_ERROR",
        insertErr?.message ?? "Failed to join trip",
        500
      );
    }

    const revision = await bumpTripRevision(
      trip.id,
      member.id,
      "member_joined",
      `${member.name} joined the trip`,
      { member_id: member.id, name: member.name }
    );

    return apiOk(
      {
        trip: { ...trip, revision },
        member,
        token: rawToken,
        recovered: false,
      },
      201
    );
  } catch (err) {
    if (err instanceof MissingSupabaseConfigError) {
      return apiError("CONFIG_MISSING", err.message, 503);
    }
    return apiError(
      "INTERNAL_ERROR",
      err instanceof Error ? err.message : "Failed to join trip",
      500
    );
  }
}
