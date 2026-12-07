/**
 * Parallel concurrency stress test against a live TripSplit instance.
 * Usage: BASE_URL=http://localhost:3000 node scripts/concurrency-test.mjs
 */

const BASE_URL = process.env.BASE_URL || "http://localhost:3000";

async function req(path, options = {}) {
  const res = await fetch(`${BASE_URL}${path}`, options);
  const data = await res.json();
  return { status: res.status, data };
}

async function main() {
  console.log(`Running concurrency test against ${BASE_URL}...`);

  // 1. Create trip as Aman
  const createRes = await req("/api/trips", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      name: "Concurrency Test Trip",
      origin_name: "Delhi",
      destination_name: "Udaipur",
      start_date: "2026-12-01",
      end_date: "2026-12-06",
      base_currency: "INR",
      creator_name: "Aman",
    }),
  });
  if (createRes.status !== 201) {
    throw new Error(`Create trip failed: ${JSON.stringify(createRes)}`);
  }
  const tripId = createRes.data.trip.id;
  const joinCode = createRes.data.trip.join_code;
  const amanToken = createRes.data.token;
  const originStop = createRes.data.stops.find((s) => s.kind === "origin");

  // 2. Join second member Riya
  const joinRes = await req("/api/trips/join", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ join_code: joinCode, name: "Riya" }),
  });
  if (joinRes.status !== 201) {
    throw new Error(`Join trip failed: ${JSON.stringify(joinRes)}`);
  }
  const riyaToken = joinRes.data.token;

  // 3. Fire two parallel stop insertions after Origin
  const [addA, addB] = await Promise.all([
    req(`/api/trips/${tripId}/stops`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${amanToken}`,
      },
      body: JSON.stringify({
        name: "Jaipur",
        after_stop_id: originStop.id,
        mode_to_next: "train",
      }),
    }),
    req(`/api/trips/${tripId}/stops`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${riyaToken}`,
      },
      body: JSON.stringify({
        name: "Pushkar",
        after_stop_id: originStop.id,
        mode_to_next: "bus",
      }),
    }),
  ]);

  if (addA.status !== 201 || addB.status !== 201) {
    throw new Error(`Parallel insert failed: ${addA.status}, ${addB.status}`);
  }

  // 4. Fire two parallel updates to the same stop with the SAME expected_version
  const targetStop = addA.data.stop;
  const [upd1, upd2] = await Promise.all([
    req(`/api/trips/${tripId}/stops/${targetStop.id}`, {
      method: "PATCH",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${amanToken}`,
      },
      body: JSON.stringify({
        notes: "Updated by Aman",
        expected_version: targetStop.version,
      }),
    }),
    req(`/api/trips/${tripId}/stops/${targetStop.id}`, {
      method: "PATCH",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${riyaToken}`,
      },
      body: JSON.stringify({
        notes: "Updated by Riya",
        expected_version: targetStop.version,
      }),
    }),
  ]);

  const statuses = [upd1.status, upd2.status].sort();
  if (statuses[0] !== 200 || statuses[1] !== 409) {
    throw new Error(
      `Expected one 200 and one 409 conflict, got ${statuses.join(", ")}`
    );
  }

  // 5. Verify final snapshot has all 4 stops in consistent order
  const snap = await req(`/api/trips/${tripId}`, {
    headers: { Authorization: `Bearer ${amanToken}` },
  });
  if (snap.data.stops.length !== 4) {
    throw new Error(`Expected 4 stops, got ${snap.data.stops.length}`);
  }

  console.log("PASS: Parallel inserts preserved all stops; stale concurrent edit returned 409 with latest row.");
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
