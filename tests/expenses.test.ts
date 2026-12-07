import { describe, expect, it } from "vitest";
import { validateAndBuildExpenseShares } from "@/lib/expenses/validate-and-build";
import type { Member, Trip } from "@/lib/types";

const trip: Pick<Trip, "base_currency" | "timezone"> = {
  base_currency: "INR",
  timezone: "Asia/Kolkata",
};

const aman: Member = {
  id: "11111111-1111-1111-1111-111111111111",
  trip_id: "t1",
  name: "Aman",
  role: "admin",
  joined_at: "2026-12-01T08:00:00+05:30",
  left_at: null,
  upi_id: null,
  color: "#12106B",
  created_at: "2026-12-01T08:00:00+05:30",
};

const neha: Member = {
  id: "22222222-2222-2222-2222-222222222222",
  trip_id: "t1",
  name: "Neha",
  role: "member",
  joined_at: "2026-12-04T18:00:00+05:30",
  left_at: null,
  upi_id: null,
  color: "#FF8A2B",
  created_at: "2026-12-04T18:00:00+05:30",
};

describe("validateAndBuildExpenseShares", () => {
  it("rejects exact split sum mismatch", () => {
    const res = validateAndBuildExpenseShares(
      "exp-1",
      {
        title: "Dinner",
        amount_minor: 10000,
        category: "food",
        expense_date: "2026-12-04",
        payer_id: aman.id,
        split_type: "exact",
        is_fixed_cost: false,
        notes: "",
        participants: [
          { member_id: aman.id, share_minor: 4000 },
          { member_id: neha.id, share_minor: 5000 },
        ],
      },
      trip,
      [aman, neha],
      aman
    );
    expect(res.ok).toBe(false);
    if (!res.ok) {
      expect(res.code).toBe("EXACT_SPLIT_MISMATCH");
    }
  });

  it("rejects non-admin adding late joiner to earlier expense, allows admin override", () => {
    const baseInput = {
      title: "Hotel",
      amount_minor: 900000,
      category: "stay" as const,
      expense_date: "2026-12-01",
      payer_id: aman.id,
      split_type: "equal" as const,
      is_fixed_cost: true,
      notes: "",
      participants: [
        { member_id: aman.id },
        { member_id: neha.id, admin_override: true },
      ],
    };

    const asMember = validateAndBuildExpenseShares(
      "exp-hotel",
      baseInput,
      trip,
      [aman, neha],
      neha
    );
    expect(asMember.ok).toBe(false);
    if (!asMember.ok) {
      expect(asMember.status).toBe(403);
    }

    const asAdmin = validateAndBuildExpenseShares(
      "exp-hotel",
      baseInput,
      trip,
      [aman, neha],
      aman
    );
    expect(asAdmin.ok).toBe(true);
    if (asAdmin.ok) {
      const nehaShare = asAdmin.shares.find((s) => s.member_id === neha.id);
      const amanShare = asAdmin.shares.find((s) => s.member_id === aman.id);
      expect(nehaShare?.admin_override).toBe(true);
      expect(amanShare?.admin_override).toBe(false);
      expect((nehaShare?.share_minor ?? 0) + (amanShare?.share_minor ?? 0)).toBe(
        900000
      );
    }
  });
});
