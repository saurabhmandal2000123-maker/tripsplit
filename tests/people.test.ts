import { describe, expect, it } from "vitest";
import { createMemberByAdminSchema, updateMemberSchema } from "@/lib/validators";
import { isMemberEligibleForDate } from "@/lib/money";
import { fromZonedTime } from "date-fns-tz";

describe("people management & backdated join/leave dates", () => {
  it("validates admin member creation and member updates", () => {
    const ok = createMemberByAdminSchema.safeParse({
      name: "Karan",
      role: "member",
      joined_at: "2026-12-01T09:00:00+05:30",
    });
    expect(ok.success).toBe(true);

    const upd = updateMemberSchema.safeParse({
      rejoin: true,
      role: "admin",
    });
    expect(upd.success).toBe(true);
  });

  it("treats backdated join and leave dates accurately in trip timezone", () => {
    const tz = "Asia/Kolkata";
    const backdatedJoin = fromZonedTime("2026-12-02T00:00:00", tz).toISOString();
    const backdatedLeave = fromZonedTime("2026-12-04T23:59:59", tz).toISOString();

    const member = { joined_at: backdatedJoin, left_at: backdatedLeave };
    expect(isMemberEligibleForDate(member, "2026-12-01", tz)).toBe(false);
    expect(isMemberEligibleForDate(member, "2026-12-02", tz)).toBe(true);
    expect(isMemberEligibleForDate(member, "2026-12-04", tz)).toBe(true);
    expect(isMemberEligibleForDate(member, "2026-12-05", tz)).toBe(false);
  });
});
