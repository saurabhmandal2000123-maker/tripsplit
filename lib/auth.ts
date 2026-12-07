import crypto from "node:crypto";
import type { Member, Trip } from "@/lib/types";
import { getSupabaseAdmin } from "@/lib/supabase/server";
import { apiError } from "@/lib/api-response";
import type { NextResponse } from "next/server";

const JOIN_CODE_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";

export const MEMBER_COLORS = [
  "#12106B",
  "#FF8A2B",
  "#16A34A",
  "#0EA5E9",
  "#8B5CF6",
  "#E11D48",
  "#0D9488",
  "#CA8A04",
] as const;

export function pickMemberColor(index: number): string {
  return MEMBER_COLORS[Math.abs(index) % MEMBER_COLORS.length]!;
}

export function generateJoinCode(length = 6): string {
  let code = "";
  for (let i = 0; i < length; i += 1) {
    code += JOIN_CODE_ALPHABET[crypto.randomInt(0, JOIN_CODE_ALPHABET.length)];
  }
  return code;
}

export function generateSecretToken(): string {
  return crypto.randomBytes(32).toString("base64url");
}

export function hashToken(token: string): string {
  return crypto.createHash("sha256").update(token).digest("hex");
}

export function extractBearerToken(req: Request): string | null {
  const header = req.headers.get("authorization");
  if (!header) return null;
  const match = /^Bearer\s+(.+)$/i.exec(header.trim());
  return match ? match[1].trim() : null;
}

export type AuthResult =
  | { ok: true; trip: Trip; member: Member }
  | { ok: false; response: NextResponse };

export async function authenticateTripMember(
  req: Request,
  tripId: string
): Promise<AuthResult> {
  const token = extractBearerToken(req);
  if (!token) {
    return {
      ok: false,
      response: apiError(
        "UNAUTHORIZED",
        "Missing Authorization: Bearer <token> header",
        401
      ),
    };
  }

  const supabase = getSupabaseAdmin();
  const tokenHash = hashToken(token);

  const { data: trip, error: tripError } = await supabase
    .from("trips")
    .select("*")
    .eq("id", tripId)
    .maybeSingle<Trip>();

  if (tripError) {
    return {
      ok: false,
      response: apiError("DB_ERROR", tripError.message, 500),
    };
  }

  if (!trip) {
    return {
      ok: false,
      response: apiError("TRIP_NOT_FOUND", "Trip not found", 404),
    };
  }

  const { data: member, error: memberError } = await supabase
    .from("members")
    .select(
      "id, trip_id, name, role, joined_at, left_at, upi_id, color, created_at"
    )
    .eq("trip_id", tripId)
    .eq("token_hash", tokenHash)
    .maybeSingle<Member>();

  if (memberError) {
    return {
      ok: false,
      response: apiError("DB_ERROR", memberError.message, 500),
    };
  }

  if (!member) {
    return {
      ok: false,
      response: apiError(
        "INVALID_TOKEN",
        "Your trip session token is invalid or expired. Rejoin using your member profile.",
        401
      ),
    };
  }

  return { ok: true, trip, member };
}

export function assertAdmin(member: Member): NextResponse | null {
  if (member.role !== "admin") {
    return apiError(
      "FORBIDDEN",
      "Only a trip admin can perform this action",
      403
    );
  }
  return null;
}

export function assertActiveTrip(trip: Trip): NextResponse | null {
  if (trip.status === "closed") {
    return apiError(
      "TRIP_CLOSED",
      "This trip is closed. Reopen it as an admin to make changes.",
      409
    );
  }
  return null;
}

export function assertActiveMember(member: Member): NextResponse | null {
  if (member.left_at !== null) {
    return apiError(
      "MEMBER_LEFT",
      "You have been marked as left from this trip and have read-only access.",
      403
    );
  }
  return null;
}
