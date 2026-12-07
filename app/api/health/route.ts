import { apiOk } from "@/lib/api-response";
import { getSupabaseAdmin, MissingSupabaseConfigError } from "@/lib/supabase/server";

export async function GET() {
  try {
    const supabase = getSupabaseAdmin();
    const { error } = await supabase.from("trips").select("id").limit(1);
    return apiOk({
      ok: !error,
      supabaseConfigured: true,
      dbReachable: !error,
    });
  } catch (err) {
    if (err instanceof MissingSupabaseConfigError) {
      return apiOk({
        ok: true,
        supabaseConfigured: false,
        dbReachable: false,
      });
    }
    return apiOk({ ok: false, supabaseConfigured: true, dbReachable: false });
  }
}
