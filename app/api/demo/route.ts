import crypto from "node:crypto";
import { addDays, format } from "date-fns";
import { fromZonedTime } from "date-fns-tz";
import { apiError, apiOk } from "@/lib/api-response";
import {
  generateJoinCode,
  generateSecretToken,
  hashToken,
  pickMemberColor,
} from "@/lib/auth";
import { computeEqualSplit } from "@/lib/money";
import { checkRateLimit, getClientIp } from "@/lib/rate-limit";
import { getSupabaseAdmin, MissingSupabaseConfigError } from "@/lib/supabase/server";
import type { Member, Trip } from "@/lib/types";

export async function POST(req: Request) {
  const ip = getClientIp(req);
  const rl = checkRateLimit(`demo:${ip}`, 15, 60_000);
  if (!rl.allowed) {
    return apiError(
      "RATE_LIMITED",
      "Too many demo trips created. Please wait a minute.",
      429,
      { retry_after: rl.retryAfterSeconds }
    );
  }

  try {
    const supabase = getSupabaseAdmin();
    const tz = "Asia/Kolkata";
    const today = new Date();
    const day1 = addDays(today, -3);
    const day2 = addDays(today, -2);
    const day3 = addDays(today, -1);
    const day4 = today;
    const day5 = addDays(today, 1);
    const day6 = addDays(today, 2);

    const fmtDate = (d: Date) => format(d, "yyyy-MM-dd");

    let joinCode = generateJoinCode();
    for (let i = 0; i < 5; i += 1) {
      const { data: ex } = await supabase
        .from("trips")
        .select("id")
        .eq("join_code", joinCode)
        .maybeSingle();
      if (!ex) break;
      joinCode = generateJoinCode();
    }

    const { data: trip, error: tripErr } = await supabase
      .from("trips")
      .insert({
        name: "Rajasthan Trip (Demo)",
        origin_name: "Delhi",
        destination_name: "Udaipur",
        start_date: fmtDate(day1),
        end_date: fmtDate(day6),
        base_currency: "INR",
        join_code: joinCode,
        timezone: tz,
        status: "active",
        budget_minor: 2000000, // Rs 20,000 demo budget
        revision: 1,
      })
      .select("*")
      .single<Trip>();

    if (tripErr || !trip) {
      return apiError("DB_ERROR", tripErr?.message ?? "Failed to create demo trip", 500);
    }

    const amanToken = generateSecretToken();
    const membersPayload = [
      {
        id: crypto.randomUUID(),
        trip_id: trip.id,
        name: "Aman",
        role: "admin",
        token_hash: hashToken(amanToken),
        joined_at: fromZonedTime(`${fmtDate(day1)}T08:00:00`, tz).toISOString(),
        upi_id: "aman@okaxis",
        color: pickMemberColor(0),
      },
      {
        id: crypto.randomUUID(),
        trip_id: trip.id,
        name: "Riya",
        role: "member",
        token_hash: hashToken(generateSecretToken()),
        joined_at: fromZonedTime(`${fmtDate(day1)}T08:30:00`, tz).toISOString(),
        upi_id: "riya@oksbi",
        color: pickMemberColor(1),
      },
      {
        id: crypto.randomUUID(),
        trip_id: trip.id,
        name: "Karan",
        role: "member",
        token_hash: hashToken(generateSecretToken()),
        joined_at: fromZonedTime(`${fmtDate(day1)}T09:00:00`, tz).toISOString(),
        upi_id: null,
        color: pickMemberColor(2),
      },
      {
        id: crypto.randomUUID(),
        trip_id: trip.id,
        name: "Neha",
        role: "member",
        token_hash: hashToken(generateSecretToken()),
        joined_at: fromZonedTime(`${fmtDate(day4)}T14:00:00`, tz).toISOString(),
        upi_id: "neha@okicici",
        color: pickMemberColor(3),
      },
    ];

    const { data: insertedMembers, error: memErr } = await supabase
      .from("members")
      .insert(membersPayload)
      .select("id, trip_id, name, role, joined_at, left_at, upi_id, color, created_at")
      .returns<Member[]>();

    if (memErr || !insertedMembers) {
      await supabase.from("trips").delete().eq("id", trip.id);
      return apiError("DB_ERROR", memErr?.message ?? "Failed to seed demo members", 500);
    }

    const aman = membersPayload[0]!;
    const riya = membersPayload[1]!;
    const karan = membersPayload[2]!;
    const neha = membersPayload[3]!;

    const stopsPayload = [
      {
        trip_id: trip.id,
        kind: "origin",
        name: "Delhi",
        lat: 28.6139,
        lng: 77.209,
        position: 1000,
        mode_to_next: "train",
        notes: "Morning Shatabdi Express from New Delhi Station",
        updated_by: aman.id,
      },
      {
        trip_id: trip.id,
        kind: "stop",
        name: "Jaipur",
        lat: 26.9124,
        lng: 75.7873,
        position: 2000,
        stay_minutes: 1440,
        mode_to_next: "car",
        notes: "Amber Fort, Hawa Mahal & Chokhi Dhani dinner",
        updated_by: aman.id,
      },
      {
        trip_id: trip.id,
        kind: "stop",
        name: "Ajmer",
        lat: 26.4499,
        lng: 74.6399,
        position: 2500,
        stay_minutes: 180,
        mode_to_next: "car",
        notes: "Mid-trip stop added between Jaipur and Pushkar",
        updated_by: riya.id,
      },
      {
        trip_id: trip.id,
        kind: "stop",
        name: "Pushkar",
        lat: 26.4897,
        lng: 74.5511,
        position: 3000,
        stay_minutes: 720,
        mode_to_next: "bus",
        notes: "Neha joins here on Day 4! Scooter ride around Pushkar Lake",
        updated_by: karan.id,
      },
      {
        trip_id: trip.id,
        kind: "destination",
        name: "Udaipur",
        lat: 24.5854,
        lng: 73.7125,
        position: 4000,
        mode_to_next: null,
        notes: "City Palace, Lake Pichola sunset boat ride",
        updated_by: aman.id,
      },
    ];

    const { error: stopsErr } = await supabase.from("stops").insert(stopsPayload);
    if (stopsErr) {
      await supabase.from("trips").delete().eq("id", trip.id);
      return apiError("DB_ERROR", stopsErr.message, 500);
    }

    const demoExpenses = [
      {
        id: crypto.randomUUID(),
        title: "Jaipur Hotel Booking",
        amount_minor: 900000,
        category: "stay",
        expense_date: fmtDate(day1),
        payer_id: aman.id,
        is_fixed_cost: true,
        notes: "Pre-booked heritage haveli for 3 early members",
        participantIds: [aman.id, riya.id, karan.id],
      },
      {
        id: crypto.randomUUID(),
        title: "Dinner in Jaipur",
        amount_minor: 240000,
        category: "food",
        expense_date: fmtDate(day2),
        payer_id: riya.id,
        is_fixed_cost: false,
        notes: "Traditional Rajasthani thali",
        participantIds: [aman.id, riya.id, karan.id],
      },
      {
        id: crypto.randomUUID(),
        title: "Ajmer Chai & Snacks",
        amount_minor: 60000,
        category: "food",
        expense_date: fmtDate(day3),
        payer_id: aman.id,
        is_fixed_cost: false,
        notes: "Pit stop on highway",
        participantIds: [aman.id, riya.id, karan.id],
      },
      {
        id: crypto.randomUUID(),
        title: "Pushkar Scooter Rental",
        amount_minor: 120000,
        category: "transport",
        expense_date: fmtDate(day4),
        payer_id: karan.id,
        is_fixed_cost: false,
        notes: "Day 4 — Neha joined and shares this expense",
        participantIds: [aman.id, riya.id, karan.id, neha.id],
      },
      {
        id: crypto.randomUUID(),
        title: "Pushkar Sunset Cafe",
        amount_minor: 160000,
        category: "food",
        expense_date: fmtDate(day4),
        payer_id: riya.id,
        is_fixed_cost: false,
        notes: "All 4 members",
        participantIds: [aman.id, riya.id, karan.id, neha.id],
      },
      {
        id: crypto.randomUUID(),
        title: "Udaipur City Palace Tickets (Planned)",
        amount_minor: 160000,
        category: "activities",
        expense_date: fmtDate(day5),
        payer_id: aman.id,
        is_fixed_cost: true,
        notes: "Pre-booked entry & boat passes for Day 5",
        participantIds: [aman.id, riya.id, karan.id, neha.id],
      },
    ];

    const expenseRows = demoExpenses.map((e) => ({
      id: e.id,
      trip_id: trip.id,
      title: e.title,
      amount_minor: e.amount_minor,
      category: e.category,
      expense_date: e.expense_date,
      payer_id: e.payer_id,
      split_type: "equal",
      is_fixed_cost: e.is_fixed_cost,
      notes: e.notes,
      created_by: e.payer_id,
    }));

    const { error: expErr } = await supabase.from("expenses").insert(expenseRows);
    if (expErr) {
      await supabase.from("trips").delete().eq("id", trip.id);
      return apiError("DB_ERROR", expErr.message, 500);
    }

    const shareRows = demoExpenses.flatMap((e) =>
      computeEqualSplit(e.id, e.amount_minor, e.participantIds).map((s) => ({
        expense_id: e.id,
        member_id: s.member_id,
        share_minor: s.share_minor,
        admin_override: false,
      }))
    );

    const { error: shErr } = await supabase.from("expense_shares").insert(shareRows);
    if (shErr) {
      await supabase.from("trips").delete().eq("id", trip.id);
      return apiError("DB_ERROR", shErr.message, 500);
    }

    await supabase.from("activity_log").insert([
      {
        trip_id: trip.id,
        member_id: aman.id,
        action: "trip_created",
        summary: "Aman created Rajasthan Trip (Demo)",
      },
      {
        trip_id: trip.id,
        member_id: riya.id,
        action: "stop_added",
        summary: "Riya inserted Ajmer between Jaipur and Pushkar",
      },
      {
        trip_id: trip.id,
        member_id: neha.id,
        action: "member_joined",
        summary: "Neha joined on Day 4 (excluded from Day 1-3 expenses)",
      },
      {
        trip_id: trip.id,
        member_id: karan.id,
        action: "expense_created",
        summary: "Karan added Pushkar Scooter Rental split among all 4",
      },
    ]);

    return apiOk(
      {
        trip,
        member: insertedMembers.find((m) => m.id === aman.id)!,
        token: amanToken,
      },
      201
    );
  } catch (err) {
    if (err instanceof MissingSupabaseConfigError) {
      return apiError("CONFIG_MISSING", err.message, 503);
    }
    return apiError(
      "INTERNAL_ERROR",
      err instanceof Error ? err.message : "Failed to create demo trip",
      500
    );
  }
}
