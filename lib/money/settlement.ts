import type { SettlementPayment } from "@/lib/types";

export interface Transfer {
  from: string;
  to: string;
  amount_minor: number;
}

function greedySettleGroup(
  entries: Array<{ id: string; net: number }>
): Transfer[] {
  const debtors = entries
    .filter((e) => e.net < 0)
    .map((e) => ({ id: e.id, amount: -e.net }))
    .sort((a, b) => b.amount - a.amount || (a.id < b.id ? -1 : 1));

  const creditors = entries
    .filter((e) => e.net > 0)
    .map((e) => ({ id: e.id, amount: e.net }))
    .sort((a, b) => b.amount - a.amount || (a.id < b.id ? -1 : 1));

  const transfers: Transfer[] = [];
  let i = 0;
  let j = 0;

  while (i < debtors.length && j < creditors.length) {
    const debtor = debtors[i]!;
    const creditor = creditors[j]!;
    const pay = Math.min(debtor.amount, creditor.amount);

    if (pay > 0) {
      transfers.push({
        from: debtor.id,
        to: creditor.id,
        amount_minor: pay,
      });
    }

    debtor.amount -= pay;
    creditor.amount -= pay;

    if (debtor.amount === 0) i += 1;
    if (creditor.amount === 0) j += 1;
  }

  return transfers;
}

/**
 * Computes a minimal set of settlement transfers from net member balances.
 * - Drops zero-net members (so circular debts that cancel out yield 0 transfers).
 * - For <= 16 non-zero members, uses bitmask DP to partition into the maximum
 *   number of zero-sum subgroups (a subgroup of k members requires <= k-1 transfers),
 *   then runs greedy matching inside each subgroup.
 * - For > 16 non-zero members, falls back to greedy matching.
 */
export function computeMinimalSettlement(
  nets: Record<string, number>
): Transfer[] {
  const nonZero = Object.entries(nets)
    .map(([id, net]) => {
      if (!Number.isSafeInteger(net)) {
        throw new Error(`Net balance for ${id} must be a safe integer`);
      }
      return { id, net };
    })
    .filter((e) => e.net !== 0)
    .sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));

  const totalNet = nonZero.reduce((sum, e) => sum + e.net, 0);
  if (totalNet !== 0) {
    throw new Error(
      `Cannot compute settlement: sum of nets is ${totalNet}, expected 0`
    );
  }

  const n = nonZero.length;
  if (n === 0) return [];

  let transfers: Transfer[];

  if (n <= 16) {
    const totalMasks = 1 << n;
    const subsetSum = new Int32Array(totalMasks);
    const zeroMasks: number[] = [];

    // Use regular JS array for subset sums in case balances exceed Int32 (>21M minor units)
    const bigSubsetSum = new Array<number>(totalMasks).fill(0);
    for (let mask = 1; mask < totalMasks; mask += 1) {
      const lsb = mask & -mask;
      const bit = Math.clz32(lsb) ^ 31;
      const sum = bigSubsetSum[mask ^ lsb]! + nonZero[bit]!.net;
      bigSubsetSum[mask] = sum;
      subsetSum[mask] = sum === 0 ? 0 : 1;
      if (sum === 0) {
        zeroMasks.push(mask);
      }
    }

    const dp = new Int16Array(totalMasks).fill(-1);
    const choice = new Int32Array(totalMasks).fill(0);
    dp[0] = 0;

    for (const mask of zeroMasks) {
      dp[mask] = 1;
      choice[mask] = mask;
      const lsb = mask & -mask;

      for (const sub of zeroMasks) {
        if (sub >= mask) break;
        if ((sub & lsb) === 0) continue;
        if ((sub & mask) !== sub) continue;

        const rem = mask ^ sub;
        if (dp[rem] > 0) {
          const candidate = dp[sub]! + dp[rem]!;
          if (candidate > dp[mask]!) {
            dp[mask] = candidate;
            choice[mask] = sub;
          }
        }
      }
    }

    const groups: Array<Array<{ id: string; net: number }>> = [];
    const stack = [totalMasks - 1];

    while (stack.length > 0) {
      const curr = stack.pop()!;
      if (curr === 0) continue;
      const sub = choice[curr]!;
      if (sub === curr || sub === 0) {
        const group: Array<{ id: string; net: number }> = [];
        for (let i = 0; i < n; i += 1) {
          if ((curr & (1 << i)) !== 0) {
            group.push(nonZero[i]!);
          }
        }
        groups.push(group);
      } else {
        stack.push(sub);
        stack.push(curr ^ sub);
      }
    }

    transfers = groups.flatMap((g) => greedySettleGroup(g));
  } else {
    transfers = greedySettleGroup(nonZero);
  }

  transfers.sort((a, b) => {
    if (a.from !== b.from) return a.from < b.from ? -1 : 1;
    if (a.to !== b.to) return a.to < b.to ? -1 : 1;
    return b.amount_minor - a.amount_minor;
  });

  // Assert conservation: applying transfers brings every net back to 0
  const check: Record<string, number> = {};
  for (const e of nonZero) {
    check[e.id] = e.net;
  }
  for (const t of transfers) {
    check[t.from] = (check[t.from] ?? 0) + t.amount_minor;
    check[t.to] = (check[t.to] ?? 0) - t.amount_minor;
  }
  for (const [id, rem] of Object.entries(check)) {
    if (rem !== 0) {
      throw new Error(
        `Settlement invariant failed for member ${id}: remaining net ${rem}`
      );
    }
  }

  return transfers;
}

export function computeRemainingSettlement(
  nets: Record<string, number>,
  recordedPayments: Array<
    Pick<SettlementPayment, "from_member" | "to_member" | "amount_minor">
  >
): Transfer[] {
  const adjusted: Record<string, number> = { ...nets };
  for (const p of recordedPayments) {
    adjusted[p.from_member] = (adjusted[p.from_member] ?? 0) + p.amount_minor;
    adjusted[p.to_member] = (adjusted[p.to_member] ?? 0) - p.amount_minor;
  }
  return computeMinimalSettlement(adjusted);
}
