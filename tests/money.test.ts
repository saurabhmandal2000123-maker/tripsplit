import crypto from "node:crypto";
import { describe, expect, it } from "vitest";
import {
  computeBalances,
  computeEqualSplit,
  computeMinimalSettlement,
  computeRemainingSettlement,
  computeTripAnalysis,
  formatMinor,
  formatMinorPlain,
  getCurrencyExponent,
  isExpenseCountedInBalances,
  isMemberEligibleForDate,
  parseMoneyToMinor,
  sha256Hex,
  validateExactSplit,
  validateParticipantsEligibility,
} from "@/lib/money";
import type { Expense, Member, Trip } from "@/lib/types";

function makeMember(
  id: string,
  name: string,
  joined_at: string,
  left_at: string | null = null,
  role: "admin" | "member" = "member"
): Member {
  return {
    id,
    trip_id: "trip-1",
    name,
    role,
    joined_at,
    left_at,
    upi_id: null,
    color: "#12106B",
    created_at: joined_at,
  };
}

describe("SHA-256 & currency helpers", () => {
  it("matches Node crypto SHA-256 identically", () => {
    const samples = [
      "",
      "exp-1:member-1",
      "Rajasthan Trip Jaipur -> Pushkar",
      "₹1,000.00 — unicode test 🚀",
    ];
    for (const s of samples) {
      const nodeHash = crypto.createHash("sha256").update(s).digest("hex");
      expect(sha256Hex(s)).toBe(nodeHash);
    }
  });

  it("handles currency exponents and strict string parsing", () => {
    expect(getCurrencyExponent("INR")).toBe(2);
    expect(getCurrencyExponent("USD")).toBe(2);
    expect(getCurrencyExponent("JPY")).toBe(0);
    expect(getCurrencyExponent("KWD")).toBe(3);

    expect(parseMoneyToMinor("1,234.50", "INR")).toBe(123450);
    expect(parseMoneyToMinor("9000", "INR")).toBe(900000);
    expect(parseMoneyToMinor("1000", "JPY")).toBe(1000);
    expect(() => parseMoneyToMinor("10.5", "JPY")).toThrow();
    expect(() => parseMoneyToMinor("10.123", "INR")).toThrow();
    expect(() => parseMoneyToMinor("-50", "INR")).toThrow();

    expect(formatMinorPlain(170000, "INR")).toBe("1700.00");
    expect(formatMinorPlain(1000, "JPY")).toBe("1000");
    expect(formatMinor(1000, "JPY", "en-US")).toContain("1,000");
  });
});

describe("Golden Fixture A: Rajasthan Trip sample scenario", () => {
  const tz = "Asia/Kolkata";
  const aman = makeMember("m-aman", "Aman", "2026-12-01T09:00:00+05:30", null, "admin");
  const riya = makeMember("m-riya", "Riya", "2026-12-01T10:00:00+05:30");
  const karan = makeMember("m-karan", "Karan", "2026-12-01T11:00:00+05:30");
  // Neha joins late on Day 4 at 8 PM IST, yet IS eligible for Day 4 expenses (day granularity)
  const neha = makeMember("m-neha", "Neha", "2026-12-04T20:00:00+05:30");
  const members = [aman, riya, karan, neha];
  const membersById = new Map(members.map((m) => [m.id, m]));

  it("computes exact balances, settlement, and enforces late-joiner rule", () => {
    // Day 1: Jaipur hotel Rs 9,000 paid by Aman, fixed, split equally among Aman, Riya, Karan
    const hotelShares = computeEqualSplit("exp-hotel", 900000, [
      aman.id,
      riya.id,
      karan.id,
    ]);
    expect(hotelShares.map((s) => s.share_minor)).toEqual([300000, 300000, 300000]);

    // Day 2: Dinner Rs 2,400 paid by Riya, equal among Aman, Riya, Karan
    const dinnerShares = computeEqualSplit("exp-dinner", 240000, [
      aman.id,
      riya.id,
      karan.id,
    ]);
    expect(dinnerShares.map((s) => s.share_minor)).toEqual([80000, 80000, 80000]);

    // Day 4: Scooter Rs 1,200 paid by Karan, equal among all four
    expect(isMemberEligibleForDate(neha, "2026-12-04", tz)).toBe(true);
    const scooterShares = computeEqualSplit("exp-scooter", 120000, [
      aman.id,
      riya.id,
      karan.id,
      neha.id,
    ]);
    expect(scooterShares.map((s) => s.share_minor)).toEqual([
      30000, 30000, 30000, 30000,
    ]);

    const expenses: Expense[] = [
      {
        id: "exp-hotel",
        trip_id: "trip-1",
        title: "Jaipur Hotel",
        amount_minor: 900000,
        category: "stay",
        expense_date: "2026-12-01",
        payer_id: aman.id,
        split_type: "equal",
        is_fixed_cost: true,
        notes: "",
        receipt_url: null,
        created_by: aman.id,
        version: 1,
        deleted_at: null,
        created_at: "2026-12-01T09:00:00Z",
        updated_at: "2026-12-01T09:00:00Z",
        shares: hotelShares.map((s) => ({
          expense_id: "exp-hotel",
          ...s,
          admin_override: false,
        })),
      },
      {
        id: "exp-dinner",
        trip_id: "trip-1",
        title: "Jaipur Dinner",
        amount_minor: 240000,
        category: "food",
        expense_date: "2026-12-02",
        payer_id: riya.id,
        split_type: "equal",
        is_fixed_cost: false,
        notes: "",
        receipt_url: null,
        created_by: riya.id,
        version: 1,
        deleted_at: null,
        created_at: "2026-12-02T20:00:00Z",
        updated_at: "2026-12-02T20:00:00Z",
        shares: dinnerShares.map((s) => ({
          expense_id: "exp-dinner",
          ...s,
          admin_override: false,
        })),
      },
      {
        id: "exp-scooter",
        trip_id: "trip-1",
        title: "Scooter Rental",
        amount_minor: 120000,
        category: "transport",
        expense_date: "2026-12-04",
        payer_id: karan.id,
        split_type: "equal",
        is_fixed_cost: false,
        notes: "",
        receipt_url: null,
        created_by: karan.id,
        version: 1,
        deleted_at: null,
        created_at: "2026-12-04T15:00:00Z",
        updated_at: "2026-12-04T15:00:00Z",
        shares: scooterShares.map((s) => ({
          expense_id: "exp-scooter",
          ...s,
          admin_override: false,
        })),
      },
    ];

    const summary = computeBalances(members, expenses, "2026-12-06");
    expect(summary.total_minor).toBe(1260000);
    expect(summary.by_member[aman.id]!.net_minor).toBe(490000);
    expect(summary.by_member[riya.id]!.net_minor).toBe(-170000);
    expect(summary.by_member[karan.id]!.net_minor).toBe(-290000);
    expect(summary.by_member[neha.id]!.net_minor).toBe(-30000);

    const netSum = summary.balances.reduce((acc, b) => acc + b.net_minor, 0);
    expect(netSum).toBe(0);

    const settlement = computeMinimalSettlement({
      [aman.id]: summary.by_member[aman.id]!.net_minor,
      [riya.id]: summary.by_member[riya.id]!.net_minor,
      [karan.id]: summary.by_member[karan.id]!.net_minor,
      [neha.id]: summary.by_member[neha.id]!.net_minor,
    });

    expect(settlement).toEqual([
      { from: karan.id, to: aman.id, amount_minor: 290000 },
      { from: neha.id, to: aman.id, amount_minor: 30000 },
      { from: riya.id, to: aman.id, amount_minor: 170000 },
    ]);

    // Partial payment mark-off updates remaining settlement
    const remaining = computeRemainingSettlement(
      {
        [aman.id]: 490000,
        [riya.id]: -170000,
        [karan.id]: -290000,
        [neha.id]: -30000,
      },
      [{ from_member: riya.id, to_member: aman.id, amount_minor: 170000 }]
    );
    expect(remaining).toEqual([
      { from: karan.id, to: aman.id, amount_minor: 290000 },
      { from: neha.id, to: aman.id, amount_minor: 30000 },
    ]);
  });

  it("rejects adding Neha to Day 1/2 expenses without admin override, and flags admin override", () => {
    const memberRes = validateParticipantsEligibility(
      [
        { member_id: aman.id },
        { member_id: riya.id },
        { member_id: neha.id },
      ],
      membersById,
      "2026-12-02",
      tz,
      "member"
    );
    expect(memberRes.ok).toBe(false);
    if (!memberRes.ok) {
      expect(memberRes.ineligibleMemberIds).toEqual([neha.id]);
    }

    const nonAdminOverride = validateParticipantsEligibility(
      [{ member_id: neha.id, admin_override: true }],
      membersById,
      "2026-12-01",
      tz,
      "member"
    );
    expect(nonAdminOverride.ok).toBe(false);
    if (!nonAdminOverride.ok) {
      expect(nonAdminOverride.code).toBe("ADMIN_REQUIRED");
    }

    const adminOverride = validateParticipantsEligibility(
      [
        { member_id: aman.id, admin_override: true },
        { member_id: neha.id, admin_override: true },
      ],
      membersById,
      "2026-12-01",
      tz,
      "admin"
    );
    expect(adminOverride.ok).toBe(true);
    if (adminOverride.ok) {
      // Eligible Aman should have admin_override=false; ineligible Neha gets admin_override=true
      expect(adminOverride.normalized).toEqual([
        { member_id: aman.id, share_minor: undefined, admin_override: false },
        { member_id: neha.id, share_minor: undefined, admin_override: true },
      ]);
    }
  });
});

describe("Golden Fixture B: Deterministic rounding", () => {
  it("splits Rs 1,000.00 (100000 paise) among 3 cleanly", () => {
    const shares = computeEqualSplit("exp-round-1", 100000, ["a", "b", "c"]);
    const amounts = shares.map((s) => s.share_minor).sort((x, y) => y - x);
    expect(amounts).toEqual([33334, 33333, 33333]);
    expect(amounts.reduce((a, b) => a + b, 0)).toBe(100000);
    // Deterministic across repeated calls
    expect(computeEqualSplit("exp-round-1", 100000, ["c", "a", "b"])).toEqual(
      shares
    );
  });

  it("splits 1 paise among 3 and 100 paise among 7", () => {
    const oneAmongThree = computeEqualSplit("exp-1p", 1, ["a", "b", "c"]);
    expect(oneAmongThree.map((s) => s.share_minor).sort((x, y) => y - x)).toEqual([
      1, 0, 0,
    ]);

    const hundredAmongSeven = computeEqualSplit(
      "exp-100p",
      100,
      ["m1", "m2", "m3", "m4", "m5", "m6", "m7"]
    );
    const sorted = hundredAmongSeven
      .map((s) => s.share_minor)
      .sort((x, y) => y - x);
    expect(sorted).toEqual([15, 15, 14, 14, 14, 14, 14]);
    expect(sorted.reduce((a, b) => a + b, 0)).toBe(100);
  });

  it("splits JPY (exponent 0) cleanly", () => {
    const totalYen = parseMoneyToMinor("1000", "JPY");
    expect(totalYen).toBe(1000);
    const shares = computeEqualSplit("exp-jpy", totalYen, ["a", "b", "c"]);
    expect(shares.map((s) => s.share_minor).sort((x, y) => y - x)).toEqual([
      334, 333, 333,
    ]);
  });

  it("validates exact split and reports exact discrepancy", () => {
    const bad = validateExactSplit(
      10000,
      [
        { member_id: "a", share_minor: 4000 },
        { member_id: "b", share_minor: 5500 },
      ],
      "INR"
    );
    expect(bad.ok).toBe(false);
    if (!bad.ok) {
      expect(bad.diffMinor).toBe(500);
      expect(bad.message).toContain("500 minor");
    }

    const good = validateExactSplit(10000, [
      { member_id: "a", share_minor: 4000 },
      { member_id: "b", share_minor: 6000 },
    ]);
    expect(good.ok).toBe(true);
  });
});

describe("Golden Fixture C, D, E, F: Circular debts, partial, payer outside split, leavers, zero-sum partitions", () => {
  it("C) collapses circular debts A->B->C->A to zero transfers", () => {
    const members = [
      makeMember("A", "A", "2026-12-01T00:00:00Z"),
      makeMember("B", "B", "2026-12-01T00:00:00Z"),
      makeMember("C", "C", "2026-12-01T00:00:00Z"),
    ];
    const expenses: Expense[] = [
      {
        id: "e1",
        trip_id: "t",
        title: "A pays for B",
        amount_minor: 50000,
        category: "food",
        expense_date: "2026-12-01",
        payer_id: "A",
        split_type: "exact",
        is_fixed_cost: false,
        notes: "",
        receipt_url: null,
        created_by: "A",
        version: 1,
        deleted_at: null,
        created_at: "",
        updated_at: "",
        shares: [{ expense_id: "e1", member_id: "B", share_minor: 50000, admin_override: false }],
      },
      {
        id: "e2",
        trip_id: "t",
        title: "B pays for C",
        amount_minor: 50000,
        category: "food",
        expense_date: "2026-12-01",
        payer_id: "B",
        split_type: "exact",
        is_fixed_cost: false,
        notes: "",
        receipt_url: null,
        created_by: "B",
        version: 1,
        deleted_at: null,
        created_at: "",
        updated_at: "",
        shares: [{ expense_id: "e2", member_id: "C", share_minor: 50000, admin_override: false }],
      },
      {
        id: "e3",
        trip_id: "t",
        title: "C pays for A",
        amount_minor: 50000,
        category: "food",
        expense_date: "2026-12-01",
        payer_id: "C",
        split_type: "exact",
        is_fixed_cost: false,
        notes: "",
        receipt_url: null,
        created_by: "C",
        version: 1,
        deleted_at: null,
        created_at: "",
        updated_at: "",
        shares: [{ expense_id: "e3", member_id: "A", share_minor: 50000, admin_override: false }],
      },
    ];
    const bal = computeBalances(members, expenses, "2026-12-02");
    const nets = Object.fromEntries(bal.balances.map((b) => [b.member_id, b.net_minor]));
    expect(nets).toEqual({ A: 0, B: 0, C: 0 });
    expect(computeMinimalSettlement(nets)).toEqual([]);
  });

  it("D) handles partial participation & payer outside split with no self-debt", () => {
    const members = [
      makeMember("A", "A", "2026-12-01T00:00:00Z"),
      makeMember("B", "B", "2026-12-01T00:00:00Z"),
      makeMember("C", "C", "2026-12-01T00:00:00Z"),
      makeMember("D", "D", "2026-12-01T00:00:00Z"),
    ];
    const expenses: Expense[] = [
      {
        id: "e1",
        trip_id: "t",
        title: "A pays for B & C only",
        amount_minor: 10000,
        category: "food",
        expense_date: "2026-12-01",
        payer_id: "A",
        split_type: "equal",
        is_fixed_cost: false,
        notes: "",
        receipt_url: null,
        created_by: "A",
        version: 1,
        deleted_at: null,
        created_at: "",
        updated_at: "",
        shares: [
          { expense_id: "e1", member_id: "B", share_minor: 5000, admin_override: false },
          { expense_id: "e1", member_id: "C", share_minor: 5000, admin_override: false },
        ],
      },
    ];

    const bal = computeBalances(members, expenses, "2026-12-01");
    expect(bal.by_member["A"]!.net_minor).toBe(10000);
    expect(bal.by_member["B"]!.net_minor).toBe(-5000);
    expect(bal.by_member["C"]!.net_minor).toBe(-5000);
    expect(bal.by_member["D"]!.net_minor).toBe(0);
  });

  it("E) handles leaver boundary at day granularity in trip timezone", () => {
    const leaver = makeMember(
      "m-leave",
      "Karan",
      "2026-12-01T09:00:00+05:30",
      "2026-12-03T14:00:00+05:30"
    );
    expect(isMemberEligibleForDate(leaver, "2026-12-03", "Asia/Kolkata")).toBe(true);
    expect(isMemberEligibleForDate(leaver, "2026-12-04", "Asia/Kolkata")).toBe(false);
  });

  it("F) finds maximum zero-sum subgroups to minimize transfer count", () => {
    // 4 members forming 2 independent pairs -> must produce 2 transfers, never 3
    const transfers4 = computeMinimalSettlement({
      A: -1000,
      B: 1000,
      C: -500,
      D: 500,
    });
    expect(transfers4).toHaveLength(2);

    // 6 members forming 2 independent 3-member groups -> must produce 4 transfers, never 5
    // Notice greedy without partition might match +700 with -600 across groups!
    const transfers6 = computeMinimalSettlement({
      A1: -600,
      A2: -100,
      A3: 700,
      B1: -400,
      B2: -400,
      B3: 800,
    });
    expect(transfers6).toHaveLength(4);

    // Fallback greedy for >16 members
    const largeNets: Record<string, number> = {};
    for (let i = 1; i <= 18; i += 1) {
      largeNets[`M${i}`] = i % 2 === 0 ? 100 : -100;
    }
    const largeTransfers = computeMinimalSettlement(largeNets);
    expect(largeTransfers.length).toBeGreaterThan(0);
    expect(largeTransfers.length).toBeLessThanOrEqual(17);
  });

  it("respects future fixed vs non-fixed expense rule and builds zero-filled analysis", () => {
    const members = [
      makeMember("A", "Aman", "2026-12-01T00:00:00Z"),
      makeMember("B", "Riya", "2026-12-01T00:00:00Z"),
    ];
    const futureFixed: Expense = {
      id: "e-fixed",
      trip_id: "t",
      title: "Day 5 Hotel",
      amount_minor: 4000,
      category: "stay",
      expense_date: "2026-12-05",
      payer_id: "A",
      split_type: "equal",
      is_fixed_cost: true,
      notes: "",
      receipt_url: null,
      created_by: "A",
      version: 1,
      deleted_at: null,
      created_at: "",
      updated_at: "",
      shares: [
        { expense_id: "e-fixed", member_id: "A", share_minor: 2000, admin_override: false },
        { expense_id: "e-fixed", member_id: "B", share_minor: 2000, admin_override: false },
      ],
    };
    const futureVariable: Expense = {
      ...futureFixed,
      id: "e-var",
      title: "Future Lunch",
      is_fixed_cost: false,
    };

    expect(isExpenseCountedInBalances(futureFixed, "2026-12-02")).toBe(true);
    expect(isExpenseCountedInBalances(futureVariable, "2026-12-02")).toBe(false);

    const trip: Pick<Trip, "start_date" | "end_date" | "status"> = {
      start_date: "2026-12-01",
      end_date: "2026-12-05",
      status: "active",
    };
    const analysis = computeTripAnalysis(
      trip,
      members,
      [futureFixed, futureVariable],
      [],
      "2026-12-02"
    );
    expect(analysis.total_minor).toBe(4000);
    expect(analysis.by_day).toHaveLength(5);
    expect(analysis.by_day.find((d) => d.date === "2026-12-05")?.fixed_minor).toBe(4000);
  });
});

describe("Golden Fixture G: Property-based invariant loop (1000 iterations)", () => {
  it("preserves exact share sum, zero-sum nets, and zero-residual settlement over 1000 random trips", () => {
    let seed = 421337;
    const rand = () => {
      seed = (seed * 1664525 + 1013904223) >>> 0;
      return seed / 0x100000000;
    };
    const randInt = (min: number, max: number) =>
      Math.floor(rand() * (max - min + 1)) + min;

    for (let iter = 0; iter < 1000; iter += 1) {
      const memberCount = randInt(2, 9);
      const members = Array.from({ length: memberCount }, (_, idx) =>
        makeMember(`m-${idx}`, `User ${idx}`, "2026-12-01T00:00:00Z")
      );
      const expenseCount = randInt(1, 10);
      const expenses: Expense[] = [];

      for (let e = 0; e < expenseCount; e += 1) {
        const amount = randInt(1, 500000);
        const payer = members[randInt(0, memberCount - 1)]!.id;
        const partCount = randInt(1, memberCount);
        const shuffled = [...members].sort(() => rand() - 0.5).slice(0, partCount);
        const partIds = shuffled.map((m) => m.id);

        let shares: Array<{ member_id: string; share_minor: number }>;
        if (e % 2 === 0) {
          shares = computeEqualSplit(`exp-${iter}-${e}`, amount, partIds);
        } else {
          // Generate random exact split summing to amount
          let remaining = amount;
          shares = partIds.map((id, idx) => {
            if (idx === partIds.length - 1) {
              return { member_id: id, share_minor: remaining };
            }
            const part = randInt(0, remaining);
            remaining -= part;
            return { member_id: id, share_minor: part };
          });
          const checkExact = validateExactSplit(amount, shares);
          expect(checkExact.ok).toBe(true);
        }

        expect(shares.reduce((s, x) => s + x.share_minor, 0)).toBe(amount);

        expenses.push({
          id: `exp-${iter}-${e}`,
          trip_id: "t",
          title: "Random",
          amount_minor: amount,
          category: "other",
          expense_date: "2026-12-01",
          payer_id: payer,
          split_type: e % 2 === 0 ? "equal" : "exact",
          is_fixed_cost: false,
          notes: "",
          receipt_url: null,
          created_by: payer,
          version: 1,
          deleted_at: null,
          created_at: "",
          updated_at: "",
          shares: shares.map((s) => ({
            expense_id: `exp-${iter}-${e}`,
            ...s,
            admin_override: false,
          })),
        });
      }

      const summary = computeBalances(members, expenses, "2026-12-01");
      const nets: Record<string, number> = {};
      let sumNet = 0;
      for (const b of summary.balances) {
        nets[b.member_id] = b.net_minor;
        sumNet += b.net_minor;
      }
      expect(sumNet).toBe(0);

      const transfers = computeMinimalSettlement(nets);
      const after: Record<string, number> = { ...nets };
      for (const tr of transfers) {
        expect(tr.amount_minor).toBeGreaterThan(0);
        expect(tr.from).not.toBe(tr.to);
        after[tr.from] = (after[tr.from] ?? 0) + tr.amount_minor;
        after[tr.to] = (after[tr.to] ?? 0) - tr.amount_minor;
      }
      for (const v of Object.values(after)) {
        expect(v).toBe(0);
      }
    }
  });
});
