import { sha256Hex } from "@/lib/money/sha256";
import { formatMinor } from "@/lib/money/currency";

export interface SplitShareResult {
  member_id: string;
  share_minor: number;
}

/**
 * Splits `amountMinor` equally among `memberIds`.
 * Remainder `r = amountMinor - floor(amountMinor / n) * n` is assigned +1 minor unit
 * to the first `r` participants sorted deterministically by `sha256(expenseId + memberId)`.
 */
export function computeEqualSplit(
  expenseId: string,
  amountMinor: number,
  memberIds: string[]
): SplitShareResult[] {
  if (!Number.isSafeInteger(amountMinor) || amountMinor <= 0) {
    throw new Error("amountMinor must be a positive safe integer");
  }
  if (memberIds.length === 0) {
    throw new Error("At least one participant is required");
  }

  const uniqueIds = Array.from(new Set(memberIds));
  if (uniqueIds.length !== memberIds.length) {
    throw new Error("Duplicate participant IDs are not allowed");
  }

  const n = uniqueIds.length;
  const base = Math.floor(amountMinor / n);
  const remainder = amountMinor - base * n;

  const ranked = uniqueIds
    .map((memberId) => ({
      memberId,
      digest: sha256Hex(`${expenseId}${memberId}`),
    }))
    .sort((a, b) => {
      if (a.digest < b.digest) return -1;
      if (a.digest > b.digest) return 1;
      return a.memberId < b.memberId ? -1 : a.memberId > b.memberId ? 1 : 0;
    });

  const shares = ranked.map((entry, idx) => ({
    member_id: entry.memberId,
    share_minor: idx < remainder ? base + 1 : base,
  }));

  const sum = shares.reduce((acc, s) => acc + s.share_minor, 0);
  if (sum !== amountMinor) {
    throw new Error(
      `Split invariant failed: sum(${sum}) !== total(${amountMinor})`
    );
  }

  return shares;
}

export type ExactSplitValidationResult =
  | { ok: true; shares: SplitShareResult[] }
  | { ok: false; diffMinor: number; message: string };

export function validateExactSplit(
  amountMinor: number,
  entries: SplitShareResult[],
  currencyCode = "INR"
): ExactSplitValidationResult {
  if (!Number.isSafeInteger(amountMinor) || amountMinor <= 0) {
    return {
      ok: false,
      diffMinor: amountMinor,
      message: "Total expense amount must be greater than zero",
    };
  }
  if (entries.length === 0) {
    return {
      ok: false,
      diffMinor: amountMinor,
      message: "At least one participant is required",
    };
  }

  const seen = new Set<string>();
  let sum = 0;

  for (const entry of entries) {
    if (seen.has(entry.member_id)) {
      return {
        ok: false,
        diffMinor: amountMinor - sum,
        message: "Duplicate participant in exact split",
      };
    }
    seen.add(entry.member_id);

    if (!Number.isSafeInteger(entry.share_minor) || entry.share_minor < 0) {
      return {
        ok: false,
        diffMinor: amountMinor - sum,
        message: "Each participant share must be a non-negative integer amount",
      };
    }
    sum += entry.share_minor;
  }

  const diff = amountMinor - sum;
  if (diff !== 0) {
    const formattedDiff = formatMinor(Math.abs(diff), currencyCode);
    return {
      ok: false,
      diffMinor: diff,
      message:
        diff > 0
          ? `Exact split shares are ${formattedDiff} (${diff} minor) short of the total`
          : `Exact split shares exceed the total by ${formattedDiff} (${Math.abs(
              diff
            )} minor)`,
    };
  }

  return { ok: true, shares: entries.map((e) => ({ ...e })) };
}
