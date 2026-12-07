import { apiOk } from "@/lib/api-response";

export interface GeocodeResult {
  name: string;
  display_name: string;
  lat: number;
  lng: number;
}

const cache = new Map<string, { ts: number; results: GeocodeResult[] }>();
let lastUpstreamRequestAt = 0;

export async function GET(req: Request) {
  const { searchParams } = new URL(req.url);
  const q = searchParams.get("q")?.trim() ?? "";

  if (q.length < 2 || q.length > 120) {
    return apiOk({ results: [], degraded: false });
  }

  const key = q.toLowerCase();
  const cached = cache.get(key);
  if (cached && Date.now() - cached.ts < 10 * 60_000) {
    return apiOk({ results: cached.results, degraded: false });
  }

  // Respect Nominatim 1 req/sec policy
  const now = Date.now();
  const waitMs = Math.max(0, 1050 - (now - lastUpstreamRequestAt));
  if (waitMs > 0) {
    await new Promise((resolve) => setTimeout(resolve, waitMs));
  }
  lastUpstreamRequestAt = Date.now();

  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 5000);
    const ua =
      process.env.NOMINATIM_USER_AGENT ||
      "TripSplit/1.0 (https://github.com/tripsplit-hackathon)";

    const url = `https://nominatim.openstreetmap.org/search?format=json&limit=5&q=${encodeURIComponent(
      q
    )}`;

    const res = await fetch(url, {
      headers: {
        "User-Agent": ua,
        Accept: "application/json",
      },
      signal: controller.signal,
    });
    clearTimeout(timer);

    if (!res.ok) {
      return apiOk({ results: [], degraded: true });
    }

    const raw = (await res.json()) as Array<{
      name?: string;
      display_name?: string;
      lat?: string;
      lon?: string;
    }>;

    const results: GeocodeResult[] = raw
      .map((item) => {
        const lat = Number(item.lat);
        const lng = Number(item.lon);
        const display = item.display_name ?? item.name ?? q;
        const shortName =
          item.name?.trim() || display.split(",")[0]?.trim() || q;
        return {
          name: shortName,
          display_name: display,
          lat,
          lng,
        };
      })
      .filter((r) => Number.isFinite(r.lat) && Number.isFinite(r.lng));

    if (cache.size > 500) {
      cache.clear();
    }
    cache.set(key, { ts: Date.now(), results });

    return apiOk({ results, degraded: false });
  } catch {
    // Graceful failure to manual entry
    return apiOk({ results: [], degraded: true });
  }
}
