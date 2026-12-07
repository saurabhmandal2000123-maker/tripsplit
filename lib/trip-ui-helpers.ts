import { differenceInCalendarDays, parseISO } from "date-fns";
import { formatInTimeZone } from "date-fns-tz";
import type { ExpenseCategory, TravelMode } from "@/lib/types";
import { formatMinorPlain } from "@/lib/money/currency";

export const EXPENSE_CATEGORIES: Array<{
  id: ExpenseCategory;
  label: string;
  color: string;
}> = [
  { id: "stay", label: "Stay", color: "#12106B" },
  { id: "food", label: "Food", color: "#FF8A2B" },
  { id: "transport", label: "Transport", color: "#0EA5E9" },
  { id: "activities", label: "Activities", color: "#8B5CF6" },
  { id: "shopping", label: "Shopping", color: "#EC4899" },
  { id: "other", label: "Other", color: "#64748B" },
];

export const TRAVEL_MODES: Array<{
  id: TravelMode;
  label: string;
  speedKmh: number;
}> = [
  { id: "car", label: "Car / Cab", speedKmh: 55 },
  { id: "bus", label: "Bus", speedKmh: 45 },
  { id: "train", label: "Train", speedKmh: 65 },
  { id: "flight", label: "Flight", speedKmh: 650 },
  { id: "bike", label: "Bike / Two-wheeler", speedKmh: 40 },
  { id: "walk", label: "Walking", speedKmh: 4.5 },
];

export function getCategoryMeta(category: ExpenseCategory) {
  return (
    EXPENSE_CATEGORIES.find((c) => c.id === category) ?? EXPENSE_CATEGORIES[5]!
  );
}

export function getTravelModeMeta(mode: TravelMode | null) {
  return TRAVEL_MODES.find((m) => m.id === mode) ?? TRAVEL_MODES[0]!;
}

export function haversineKm(
  lat1: number,
  lon1: number,
  lat2: number,
  lon2: number
): number {
  const R = 6371;
  const dLat = ((lat2 - lat1) * Math.PI) / 180;
  const dLon = ((lon2 - lon1) * Math.PI) / 180;
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos((lat1 * Math.PI) / 180) *
      Math.cos((lat2 * Math.PI) / 180) *
      Math.sin(dLon / 2) *
      Math.sin(dLon / 2);
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return R * c;
}

export function estimateLegTravel(
  from: { lat: number | null; lng: number | null; mode_to_next: TravelMode | null },
  to: { lat: number | null; lng: number | null }
): { distanceKm: number; durationMinutes: number; label: string } | null {
  if (
    from.lat === null ||
    from.lng === null ||
    to.lat === null ||
    to.lng === null
  ) {
    return null;
  }
  const straightKm = haversineKm(from.lat, from.lng, to.lat, to.lng);
  const mode = from.mode_to_next ?? "car";
  const multiplier = mode === "flight" ? 1.05 : 1.22; // road/rail detour factor vs great-circle
  const distanceKm = Math.round(straightKm * multiplier);
  const speed = getTravelModeMeta(mode).speedKmh;
  const overheadMinutes = mode === "flight" ? 60 : 0;
  const durationMinutes = Math.max(
    5,
    Math.round((distanceKm / speed) * 60) + overheadMinutes
  );

  const hrs = Math.floor(durationMinutes / 60);
  const mins = durationMinutes % 60;
  const timeText = hrs > 0 ? `${hrs}h ${mins}m` : `${mins}m`;
  return {
    distanceKm,
    durationMinutes,
    label: `Est. ~${distanceKm} km · ~${timeText}`,
  };
}

export function getTripDayCounter(
  startDate: string,
  endDate: string,
  timezone: string
): { label: string; currentDay: number; totalDays: number; todayStr: string } {
  const todayStr = formatInTimeZone(new Date(), timezone, "yyyy-MM-dd");
  const start = parseISO(startDate);
  const end = parseISO(endDate);
  const today = parseISO(todayStr);

  const totalDays = Math.max(1, differenceInCalendarDays(end, start) + 1);
  const offset = differenceInCalendarDays(today, start) + 1;

  if (offset < 1) {
    const daysUntil = Math.abs(offset) + 1;
    return {
      label: `Starts in ${daysUntil} day${daysUntil === 1 ? "" : "s"}`,
      currentDay: 0,
      totalDays,
      todayStr,
    };
  }
  if (offset > totalDays) {
    return {
      label: `${totalDays}-day trip completed`,
      currentDay: totalDays,
      totalDays,
      todayStr,
    };
  }
  return {
    label: `Day ${offset} of ${totalDays}`,
    currentDay: offset,
    totalDays,
    todayStr,
  };
}

export function buildUpiDeepLink(
  upiId: string,
  payeeName: string,
  amountMinor: number,
  currencyCode: string,
  note = "TripSplit Settlement"
): string {
  const amountStr = formatMinorPlain(amountMinor, currencyCode);
  const params = new URLSearchParams({
    pa: upiId,
    pn: payeeName,
    am: amountStr,
    cu: currencyCode.toUpperCase(),
    tn: note,
  });
  return `upi://pay?${params.toString()}`;
}
