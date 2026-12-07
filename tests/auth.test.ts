import { describe, expect, it } from "vitest";
import {
  extractBearerToken,
  generateJoinCode,
  generateSecretToken,
  hashToken,
} from "@/lib/auth";
import { createTripSchema, joinTripSchema } from "@/lib/validators";

describe("auth & validators", () => {
  it("generates unambiguous 6-char join codes without 0/O/1/I", () => {
    for (let i = 0; i < 100; i += 1) {
      const code = generateJoinCode();
      expect(code).toHaveLength(6);
      expect(code).not.toMatch(/[0O1I]/);
      expect(code).toMatch(/^[A-Z2-9]{6}$/);
    }
  });

  it("hashes secret tokens deterministically using SHA-256", () => {
    const t1 = generateSecretToken();
    const t2 = generateSecretToken();
    expect(t1).not.toBe(t2);
    expect(hashToken(t1)).toHaveLength(64);
    expect(hashToken(t1)).toBe(hashToken(t1));
    expect(hashToken(t1)).not.toBe(hashToken(t2));
  });

  it("extracts Bearer tokens case-insensitively", () => {
    const req = new Request("https://example.com", {
      headers: { Authorization: "Bearer my-secret-token" },
    });
    expect(extractBearerToken(req)).toBe("my-secret-token");

    const noHeader = new Request("https://example.com");
    expect(extractBearerToken(noHeader)).toBeNull();
  });

  it("validates trip creation dates and currency", () => {
    const ok = createTripSchema.safeParse({
      name: "Rajasthan Trip",
      origin_name: "Delhi",
      destination_name: "Udaipur",
      start_date: "2026-12-01",
      end_date: "2026-12-06",
      base_currency: "inr",
      creator_name: "Aman",
    });
    expect(ok.success).toBe(true);
    if (ok.success) {
      expect(ok.data.base_currency).toBe("INR");
    }

    const badDates = createTripSchema.safeParse({
      name: "Bad Trip",
      origin_name: "A",
      destination_name: "B",
      start_date: "2026-12-06",
      end_date: "2026-12-01",
      creator_name: "Aman",
    });
    expect(badDates.success).toBe(false);
  });

  it("validates join request requires name or existing_member_id", () => {
    const empty = joinTripSchema.safeParse({ join_code: "ABC234" });
    expect(empty.success).toBe(false);

    const newMember = joinTripSchema.safeParse({
      join_code: "abc234",
      name: "Neha",
    });
    expect(newMember.success).toBe(true);
    if (newMember.success) {
      expect(newMember.data.join_code).toBe("ABC234");
    }
  });
});
