const TOKEN_PREFIX = "tripsplit:token:";
const RECENT_KEY = "tripsplit:recent";

export interface RecentTripEntry {
  id: string;
  name: string;
  join_code: string;
  member_name: string;
  role: "admin" | "member";
  updated_at: string;
}

export function getTripToken(tripId: string): string | null {
  if (typeof window === "undefined") return null;
  try {
    return window.localStorage.getItem(`${TOKEN_PREFIX}${tripId}`);
  } catch {
    return null;
  }
}

export function saveTripSession(
  trip: { id: string; name: string; join_code: string },
  member: { name: string; role: "admin" | "member" },
  token: string
): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(`${TOKEN_PREFIX}${trip.id}`, token);
    const recent = getRecentTrips().filter((t) => t.id !== trip.id);
    recent.unshift({
      id: trip.id,
      name: trip.name,
      join_code: trip.join_code,
      member_name: member.name,
      role: member.role,
      updated_at: new Date().toISOString(),
    });
    window.localStorage.setItem(RECENT_KEY, JSON.stringify(recent.slice(0, 10)));
  } catch {
    // Ignore storage quota errors
  }
}

export function clearTripToken(tripId: string): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.removeItem(`${TOKEN_PREFIX}${tripId}`);
  } catch {
    // Ignore
  }
}

export function getRecentTrips(): RecentTripEntry[] {
  if (typeof window === "undefined") return [];
  try {
    const raw = window.localStorage.getItem(RECENT_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function saveOfflineSnapshot<T>(tripId: string, snapshot: T): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(
      `tripsplit:snapshot:${tripId}`,
      JSON.stringify({ savedAt: new Date().toISOString(), data: snapshot })
    );
  } catch {
    // Ignore storage quota errors
  }
}

export function loadOfflineSnapshot<T>(
  tripId: string
): { savedAt: string; data: T } | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = window.localStorage.getItem(`tripsplit:snapshot:${tripId}`);
    if (!raw) return null;
    return JSON.parse(raw) as { savedAt: string; data: T };
  } catch {
    return null;
  }
}
