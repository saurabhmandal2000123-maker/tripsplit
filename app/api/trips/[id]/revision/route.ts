import { apiError, apiOk } from "@/lib/api-response";
import { authenticateTripMember } from "@/lib/auth";
import { getSupabaseAdmin, MissingSupabaseConfigError } from "@/lib/supabase/server";
import type { ActivityLog } from "@/lib/types";

type RouteContext = { params: Promise<{ id: string }> };

export async function GET(req: Request, context: RouteContext) {
  const { id } = await context.params;
  try {
    const auth = await authenticateTripMember(req, id);
    if (!auth.ok) return auth.response;

    const supabase = getSupabaseAdmin();
    const { data: latestActivity } = await supabase
      .from("activity_log")
      .select("id, member_id, action, summary, created_at")
      .eq("trip_id", id)
      .order("created_at", { ascending: false })
      .limit(1)
      .maybeSingle<Partial<ActivityLog>>();

    return apiOk({
      revision: Number(auth.trip.revision),
      status: auth.trip.status,
      latest_activity: latestActivity ?? null,
    });
  } catch (err) {
    if (err instanceof MissingSupabaseConfigError) {
      return apiError("CONFIG_MISSING", err.message, 503);
    }
    return apiError(
      "INTERNAL_ERROR",
      err instanceof Error ? err.message : "Failed to fetch revision",
      500
    );
  }
}
