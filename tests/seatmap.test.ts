import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import test from 'node:test';
import { createApp, type AppServerOptions } from '../server.ts';
import { BookingConflictError, createSeatMapDatabase } from '../server/db.ts';
import {
  HALL_CATALOG,
  ROWS_A_TO_J,
  SEATS_1_TO_16,
  SHOW_CATALOG,
  SHOW_HALL_SEATS,
} from '../src/data/catalog.ts';
import { recommendSeats } from '../src/engine/seatRecommendation.ts';
import type { SeatDefinition, SeatStatus } from '../src/types/seatmap.ts';

function makeBlankRow(
  rowLabel: string,
  rowIndex: number,
  aisleAfterSeats: number[] = [4, 12],
): SeatDefinition[] {
  const seats: SeatDefinition[] = [];
  const sortedAisles = [...aisleAfterSeats].sort((a, b) => a - b);
  const aisleSet = new Set(sortedAisles);
  for (let n = 1; n <= SEATS_1_TO_16; n++) {
    const inCenter =
      sortedAisles.length > 1
        ? n > sortedAisles[0] && n <= sortedAisles[sortedAisles.length - 1]
        : n >= 4 && n <= 13;
    seats.push({
      id: `test-${rowLabel}${n}`,
      rowLabel,
      rowIndex,
      seatNumber: n,
      code: `${rowLabel}${n}`,
      segmentIndex: sortedAisles.filter((a) => n > a).length,
      aisleLeft: aisleSet.has(n - 1),
      aisleRight: aisleSet.has(n),
      category: rowIndex >= 4 && rowIndex <= 6 && inCenter ? 'premium' : 'standard',
      price: rowIndex >= 4 && rowIndex <= 6 && inCenter ? 24 : 16,
      accessible: rowLabel === 'A' && (n === 1 || n === 2 || n === 15 || n === 16),
      defaultBooked: false,
      defaultBlocked: false,
    });
  }
  return seats;
}

function makeBlankGrid(aisleAfterSeats: number[] = [4, 12]): {
  seats: SeatDefinition[];
  inventory: Record<string, SeatStatus>;
} {
  const seats = ROWS_A_TO_J.flatMap((r, idx) => makeBlankRow(r, idx, aisleAfterSeats));
  const inventory: Record<string, SeatStatus> = {};
  for (const s of seats) inventory[s.id] = 'available';
  return { seats, inventory };
}

function startEphemeralServer(
  dbPath: string,
  options?: AppServerOptions,
) {
  const { app, db } = createApp(dbPath, options);
  const server = app.listen(0);
  const address = server.address();
  const port = typeof address === 'object' && address ? address.port : 0;
  const baseUrl = `http://127.0.0.1:${port}`;
  return {
    baseUrl,
    db,
    close: () =>
      new Promise<void>((resolve) => {
        server.close(() => {
          db.close();
          resolve();
        });
      }),
  };
}

test('1. One-seat request selects optimal center seat', () => {
  const { seats, inventory } = makeBlankGrid([4, 12]);
  const res = recommendSeats({
    seats,
    rows: ROWS_A_TO_J,
    seatsPerRow: 16,
    aisleAfterSeats: [4, 12],
    inventory,
    requestedCount: 1,
    categoryPreference: 'any',
    viewingPreference: 'center',
  });

  assert.ok(res.bestGroup);
  assert.equal(res.bestGroup.seats.length, 1);
  assert.equal(res.bestGroup.rowLabel, 'E');
  assert.ok([8, 9].includes(res.bestGroup.seatNumbers[0]));
});

test('2. Multiple adjacent seats (4) available in center', () => {
  const { seats, inventory } = makeBlankGrid([4, 12]);
  const res = recommendSeats({
    seats,
    rows: ROWS_A_TO_J,
    seatsPerRow: 16,
    aisleAfterSeats: [4, 12],
    inventory,
    requestedCount: 4,
    categoryPreference: 'any',
    viewingPreference: 'center',
  });

  assert.ok(res.bestGroup);
  assert.equal(res.bestGroup.isExactMatch, true);
  assert.equal(res.bestGroup.seats.length, 4);
  assert.deepEqual(res.bestGroup.seatNumbers, [7, 8, 9, 10]);
  assert.equal(res.bestGroup.totalPrice, 96);
});

test('3. Booked seat between seats is never bridged', () => {
  const { seats, inventory } = makeBlankGrid([4, 12]);
  for (const s of seats) {
    if (s.rowLabel !== 'E') inventory[s.id] = 'booked';
  }
  inventory['test-E8'] = 'booked';

  const res = recommendSeats({
    seats,
    rows: ROWS_A_TO_J,
    seatsPerRow: 16,
    aisleAfterSeats: [4, 12],
    inventory,
    requestedCount: 4,
    categoryPreference: 'any',
    viewingPreference: 'center',
  });

  assert.ok(res.bestGroup);
  assert.deepEqual(res.bestGroup.seatNumbers, [9, 10, 11, 12]);
  assert.equal(res.bestGroup.seats.some((s) => s.seatNumber === 8), false);
});

test('4. Aisle gaps are never crossed', () => {
  const { seats, inventory } = makeBlankGrid([4, 12]);
  for (const s of seats) inventory[s.id] = 'booked';
  inventory['test-E3'] = 'available';
  inventory['test-E4'] = 'available';
  inventory['test-E5'] = 'available';
  inventory['test-E6'] = 'available';

  const res = recommendSeats({
    seats,
    rows: ROWS_A_TO_J,
    seatsPerRow: 16,
    aisleAfterSeats: [4, 12],
    inventory,
    requestedCount: 4,
    categoryPreference: 'any',
    viewingPreference: 'center',
  });

  assert.equal(res.bestGroup, null);
  assert.ok(res.splitSuggestion);
  assert.equal(res.splitSuggestion.groups.length, 2);
});

test('5. No adjacent group available returns null bestGroup without reducing requestedCount', () => {
  const { seats, inventory } = makeBlankGrid([4, 12]);
  for (const s of seats) inventory[s.id] = 'booked';
  inventory['test-E5'] = 'available';
  inventory['test-E7'] = 'available';
  inventory['test-E9'] = 'available';

  const res = recommendSeats({
    seats,
    rows: ROWS_A_TO_J,
    seatsPerRow: 16,
    aisleAfterSeats: [4, 12],
    inventory,
    requestedCount: 3,
    categoryPreference: 'any',
    viewingPreference: 'center',
  });

  assert.equal(res.requestedCount, 3);
  assert.equal(res.bestGroup, null);
  assert.ok(res.splitSuggestion);
  assert.equal(res.splitSuggestion.totalSeats, 3);
});

test('6. Full center row skips cleanly to next best available row', () => {
  const { seats, inventory } = makeBlankGrid([4, 12]);
  for (const s of seats) {
    if (s.rowLabel === 'E') inventory[s.id] = 'booked';
  }

  const res = recommendSeats({
    seats,
    rows: ROWS_A_TO_J,
    seatsPerRow: 16,
    aisleAfterSeats: [4, 12],
    inventory,
    requestedCount: 4,
    categoryPreference: 'any',
    viewingPreference: 'center',
  });

  assert.ok(res.bestGroup);
  assert.notEqual(res.bestGroup.rowLabel, 'E');
  assert.ok(['D', 'F'].includes(res.bestGroup.rowLabel));
});

test('7. Different quantities (2, 3, 5, 8) and invalid quantities handled accurately', () => {
  const { seats, inventory } = makeBlankGrid([4, 12]);

  for (const qty of [2, 3, 5, 8]) {
    const res = recommendSeats({
      seats,
      rows: ROWS_A_TO_J,
      seatsPerRow: 16,
      aisleAfterSeats: [4, 12],
      inventory,
      requestedCount: qty,
      categoryPreference: 'any',
      viewingPreference: 'center',
    });
    assert.ok(res.bestGroup);
    assert.equal(res.bestGroup.seats.length, qty);
  }

  for (const badQty of [0, -2, 2.5, 9, Number.NaN]) {
    const res = recommendSeats({
      seats,
      rows: ROWS_A_TO_J,
      seatsPerRow: 16,
      aisleAfterSeats: [4, 12],
      inventory,
      requestedCount: badQty,
      categoryPreference: 'any',
      viewingPreference: 'center',
    });
    assert.equal(res.isInvalidQuantity, true);
    assert.equal(res.bestGroup, null);
    assert.deepEqual(res.alternatives, []);
  }
});

test('8. Viewing preferences, category filtering, and non-overlapping alternatives', () => {
  const { seats, inventory } = makeBlankGrid([4, 12]);

  const frontRes = recommendSeats({
    seats,
    rows: ROWS_A_TO_J,
    seatsPerRow: 16,
    aisleAfterSeats: [4, 12],
    inventory,
    requestedCount: 2,
    categoryPreference: 'standard',
    viewingPreference: 'front',
  });
  assert.ok(frontRes.bestGroup);
  assert.ok(['A', 'B', 'C'].includes(frontRes.bestGroup.rowLabel));

  const accRes = recommendSeats({
    seats,
    rows: ROWS_A_TO_J,
    seatsPerRow: 16,
    aisleAfterSeats: [4, 12],
    inventory,
    requestedCount: 2,
    categoryPreference: 'accessible',
    viewingPreference: 'center',
  });
  assert.ok(accRes.bestGroup);
  assert.equal(accRes.bestGroup.seats.every((s) => s.accessible), true);

  const altRes = recommendSeats({
    seats,
    rows: ROWS_A_TO_J,
    seatsPerRow: 16,
    aisleAfterSeats: [4, 12],
    inventory,
    requestedCount: 4,
    categoryPreference: 'any',
    viewingPreference: 'center',
  });
  assert.ok(altRes.bestGroup);
  const bestIds = new Set(altRes.bestGroup.seats.map((s) => s.id));
  for (const alt of altRes.alternatives) {
    assert.ok(alt.score <= altRes.bestGroup.score);
    assert.equal(alt.seats.some((s) => bestIds.has(s.id)), false);
  }
});

test('9. Successful booking lifecycle & normalized catalog endpoints', async () => {
  const srv = startEphemeralServer(':memory:');
  try {
    const venuesRes = await fetch(`${srv.baseUrl}/api/venues`);
    assert.equal(venuesRes.status, 200);
    const venuesData = await venuesRes.json();
    assert.equal(venuesData.venues.length, 5);

    const showsRes = await fetch(`${srv.baseUrl}/api/shows?bookingType=cinema`);
    assert.equal(showsRes.status, 200);
    const showsData = await showsRes.json();
    assert.equal(showsData.shows.length, 22);

    const theatreRes = await fetch(`${srv.baseUrl}/api/shows?bookingType=theatre`);
    assert.equal(theatreRes.status, 400);
    const theatreErr = await theatreRes.json();
    assert.equal(theatreErr.code, 'VALIDATION_ERROR');

    const show = SHOW_CATALOG[0];
    const showtimeId = show.showtimes[0].id;
    const seatA = `${show.id}-C5`;
    const seatB = `${show.id}-C6`;

    // Confirming without holding first must be rejected cleanly (410 HOLD_REQUIRED)
    const noHoldRes = await fetch(`${srv.baseUrl}/api/bookings`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        eventId: show.id,
        showtimeId,
        sessionId: 'sess-lifecycle',
        seatIds: [seatA, seatB],
        attendeeName: 'Morgan Lee',
        attendeeEmail: 'morgan@example.com',
        deliveryMethod: 'mobile_qr',
      }),
    });
    assert.equal(noHoldRes.status, 410);
    const noHoldJson = await noHoldRes.json();
    assert.equal(noHoldJson.code, 'HOLD_REQUIRED');

    // Step 1: Hold seats
    const holdRes = await fetch(`${srv.baseUrl}/api/holds`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        eventId: show.id,
        showtimeId,
        sessionId: 'sess-lifecycle',
        seatIds: [seatA, seatB],
      }),
    });
    assert.equal(holdRes.status, 200);
    const holdJson = await holdRes.json();
    assert.ok(holdJson.expiresAt > Date.now());

    // Step 2: Confirm booking atomically
    const bookRes = await fetch(`${srv.baseUrl}/api/bookings`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        eventId: show.id,
        showtimeId,
        sessionId: 'sess-lifecycle',
        seatIds: [seatA, seatB],
        attendeeName: 'Morgan Lee',
        attendeeEmail: 'morgan@example.com',
        deliveryMethod: 'mobile_qr',
      }),
    });
    assert.equal(bookRes.status, 201);
    const bookJson = await bookRes.json();
    assert.equal(bookJson.booking.status, 'CONFIRMED');
    assert.equal(bookJson.booking.seats.length, 2);

    // Step 3: Retrieve booking by ref (with matching session ownership header)
    const detailRes = await fetch(
      `${srv.baseUrl}/api/bookings/${encodeURIComponent(bookJson.booking.bookingRef)}`,
      { headers: { 'X-Session-Id': 'sess-lifecycle' } },
    );
    assert.equal(detailRes.status, 200);
    const detailJson = await detailRes.json();
    assert.equal(detailJson.booking.bookingRef, bookJson.booking.bookingRef);

    // Step 4: Verify inventory marks both seats as booked
    const invRes = await fetch(
      `${srv.baseUrl}/api/showtimes/${show.id}/${showtimeId}/seats?sessionId=other-viewer`,
    );
    const invJson = await invRes.json();
    const sA = invJson.seats.find((s: { id: string }) => s.id === seatA);
    assert.equal(sA.status, 'booked');
  } finally {
    await srv.close();
  }
});

test('10. Simultaneous attempts & duplicate booking prevention', async () => {
  const srv = startEphemeralServer(':memory:');
  try {
    const show = SHOW_CATALOG[0];
    const showtimeId = show.showtimes[0].id;
    const targetSeat = `${show.id}-B6`;

    // A: Two different sessions simultaneously try to hold the same seat
    const [hold1, hold2] = await Promise.all([
      fetch(`${srv.baseUrl}/api/holds`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          eventId: show.id,
          showtimeId,
          sessionId: 'user-alpha',
          seatIds: [targetSeat],
        }),
      }),
      fetch(`${srv.baseUrl}/api/holds`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          eventId: show.id,
          showtimeId,
          sessionId: 'user-beta',
          seatIds: [targetSeat],
        }),
      }),
    ]);

    const holdStatuses = [hold1.status, hold2.status].sort();
    assert.deepEqual(holdStatuses, [200, 409]);
    const winnerSession = hold1.status === 200 ? 'user-alpha' : 'user-beta';
    const loserSession = winnerSession === 'user-alpha' ? 'user-beta' : 'user-alpha';

    // B: Loser cannot confirm someone else's held seat
    const hijackRes = await fetch(`${srv.baseUrl}/api/bookings`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        eventId: show.id,
        showtimeId,
        sessionId: loserSession,
        seatIds: [targetSeat],
        attendeeName: 'Hijacker',
        attendeeEmail: 'hijack@example.com',
        deliveryMethod: 'mobile_qr',
      }),
    });
    assert.equal(hijackRes.status, 409);

    // C: Double-submit race on the winning session -> exactly ONE succeeds (201) and one gets 409
    const [conf1, conf2] = await Promise.all([
      fetch(`${srv.baseUrl}/api/bookings`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          eventId: show.id,
          showtimeId,
          sessionId: winnerSession,
          seatIds: [targetSeat],
          attendeeName: 'Winner',
          attendeeEmail: 'winner@example.com',
          deliveryMethod: 'mobile_qr',
        }),
      }),
      fetch(`${srv.baseUrl}/api/bookings`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          eventId: show.id,
          showtimeId,
          sessionId: winnerSession,
          seatIds: [targetSeat],
          attendeeName: 'Winner',
          attendeeEmail: 'winner@example.com',
          deliveryMethod: 'mobile_qr',
        }),
      }),
    ]);
    assert.deepEqual([conf1.status, conf2.status].sort(), [201, 409]);

    // D: Duplicate seat booking after confirmation returns 409
    assert.throws(
      () =>
        srv.db.holdSeats({
          eventId: show.id,
          showtimeId,
          sessionId: 'third-user',
          seatIds: [targetSeat],
        }),
      (err: unknown) => err instanceof BookingConflictError,
    );
  } finally {
    await srv.close();
  }
});

test('11. Hold expiration frees seats and rejects expired confirmation with 410', async () => {
  let fakeNow = 1_700_000_000_000;
  const srv = startEphemeralServer(':memory:', {
    holdDurationMs: 5000,
    now: () => fakeNow,
  });

  try {
    const show = SHOW_CATALOG[0];
    const showtimeId = show.showtimes[0].id;
    const seatId = `${show.id}-B8`;

    const holdA = await fetch(`${srv.baseUrl}/api/holds`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        eventId: show.id,
        showtimeId,
        sessionId: 'session-A',
        seatIds: [seatId],
      }),
    });
    assert.equal(holdA.status, 200);

    // Before expiry, Session B gets 409
    const blockedB = await fetch(`${srv.baseUrl}/api/holds`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        eventId: show.id,
        showtimeId,
        sessionId: 'session-B',
        seatIds: [seatId],
      }),
    });
    assert.equal(blockedB.status, 409);

    // Advance clock past hold expiration
    fakeNow += 6000;

    // Session A tries to confirm expired hold -> 410 HOLD_EXPIRED
    const expiredConfirm = await fetch(`${srv.baseUrl}/api/bookings`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        eventId: show.id,
        showtimeId,
        sessionId: 'session-A',
        seatIds: [seatId],
        attendeeName: 'Late User',
        attendeeEmail: 'late@example.com',
        deliveryMethod: 'mobile_qr',
      }),
    });
    assert.equal(expiredConfirm.status, 410);
    const expiredJson = await expiredConfirm.json();
    assert.equal(expiredJson.code, 'HOLD_EXPIRED');

    // Now Session B can hold and confirm that same seat
    const holdB = await fetch(`${srv.baseUrl}/api/holds`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        eventId: show.id,
        showtimeId,
        sessionId: 'session-B',
        seatIds: [seatId],
      }),
    });
    assert.equal(holdB.status, 200);

    const confirmB = await fetch(`${srv.baseUrl}/api/bookings`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        eventId: show.id,
        showtimeId,
        sessionId: 'session-B',
        seatIds: [seatId],
        attendeeName: 'Prompt User',
        attendeeEmail: 'prompt@example.com',
        deliveryMethod: 'will_call',
      }),
    });
    assert.equal(confirmB.status, 201);
  } finally {
    await srv.close();
  }
});

test('12. Cancellation releases seats for re-booking while preserving history', async () => {
  const srv = startEphemeralServer(':memory:');
  try {
    const show = SHOW_CATALOG[0];
    const showtimeId = show.showtimes[0].id;
    const seatId = `${show.id}-C4`;

    await fetch(`${srv.baseUrl}/api/holds`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        eventId: show.id,
        showtimeId,
        sessionId: 'canceller-1',
        seatIds: [seatId],
      }),
    });
    const bookRes = await fetch(`${srv.baseUrl}/api/bookings`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        eventId: show.id,
        showtimeId,
        sessionId: 'canceller-1',
        seatIds: [seatId],
        attendeeName: 'Jordan Taylor',
        attendeeEmail: 'jordan@example.com',
        deliveryMethod: 'mobile_qr',
      }),
    });
    const { booking } = await bookRes.json();

    // Cancel booking
    const cancelRes = await fetch(
      `${srv.baseUrl}/api/bookings/${encodeURIComponent(booking.bookingRef)}/cancel`,
      {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-Session-Id': 'canceller-1',
        },
        body: JSON.stringify({ sessionId: 'canceller-1' }),
      },
    );
    assert.equal(cancelRes.status, 200);
    const cancelJson = await cancelRes.json();
    assert.equal(cancelJson.booking.status, 'CANCELLED');
    assert.equal(cancelJson.booking.seats[0].seatStatus, 'RELEASED');

    // Second cancel returns 409 ALREADY_CANCELLED
    const cancelAgain = await fetch(
      `${srv.baseUrl}/api/bookings/${encodeURIComponent(booking.bookingRef)}/cancel`,
      {
        method: 'POST',
        headers: { 'X-Session-Id': 'canceller-1' },
      },
    );
    assert.equal(cancelAgain.status, 409);

    // Another customer can now hold & book the released seat
    const rehold = await fetch(`${srv.baseUrl}/api/holds`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        eventId: show.id,
        showtimeId,
        sessionId: 'new-customer',
        seatIds: [seatId],
      }),
    });
    assert.equal(rehold.status, 200);

    const rebook = await fetch(`${srv.baseUrl}/api/bookings`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        eventId: show.id,
        showtimeId,
        sessionId: 'new-customer',
        seatIds: [seatId],
        attendeeName: 'Samira Chen',
        attendeeEmail: 'samira@example.com',
        deliveryMethod: 'mobile_qr',
      }),
    });
    assert.equal(rebook.status, 201);
  } finally {
    await srv.close();
  }
});

test('13. Persistence across full server/database restart', async () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'seatmap-restart-'));
  const dbFile = path.join(tmpDir, 'seatmap-test.db');

  try {
    const show = SHOW_CATALOG[1];
    const showtimeId = show.showtimes[0].id;
    const seatId = `${show.id}-B10`;
    let createdRef = '';

    // Server Instance 1: hold and confirm booking
    const srv1 = startEphemeralServer(dbFile);
    try {
      await fetch(`${srv1.baseUrl}/api/holds`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          eventId: show.id,
          showtimeId,
          sessionId: 'persist-sess',
          seatIds: [seatId],
        }),
      });
      const res = await fetch(`${srv1.baseUrl}/api/bookings`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          eventId: show.id,
          showtimeId,
          sessionId: 'persist-sess',
          seatIds: [seatId],
          attendeeName: 'Persist User',
          attendeeEmail: 'persist@example.com',
          deliveryMethod: 'mobile_qr',
        }),
      });
      assert.equal(res.status, 201);
      const json = await res.json();
      createdRef = json.booking.bookingRef;
    } finally {
      await srv1.close();
    }

    // Server Instance 2 (cold restart on same SQLite file)
    const srv2 = startEphemeralServer(dbFile);
    try {
      const getBooking = await fetch(
        `${srv2.baseUrl}/api/bookings/${encodeURIComponent(createdRef)}`,
        { headers: { 'X-Session-Id': 'persist-sess' } },
      );
      assert.equal(getBooking.status, 200);
      const bookingData = await getBooking.json();
      assert.equal(bookingData.booking.status, 'CONFIRMED');
      assert.equal(bookingData.booking.seats[0].id, seatId);

      const invRes = await fetch(
        `${srv2.baseUrl}/api/showtimes/${show.id}/${showtimeId}/seats?sessionId=viewer-after-restart`,
      );
      const invJson = await invRes.json();
      const seatObj = invJson.seats.find((s: { id: string }) => s.id === seatId);
      assert.equal(seatObj.status, 'booked');
    } finally {
      await srv2.close();
    }
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test('14. API error handling for invalid show IDs, seat IDs, quantities, and malformed JSON', async () => {
  const srv = startEphemeralServer(':memory:');
  try {
    const missingShow = await fetch(
      `${srv.baseUrl}/api/showtimes/nonexistent-show/fri-1915/seats`,
    );
    assert.equal(missingShow.status, 404);

    const missingShowtime = await fetch(
      `${srv.baseUrl}/api/showtimes/${SHOW_CATALOG[0].id}/bad-time/seats`,
    );
    assert.equal(missingShowtime.status, 404);

    const badSeat = await fetch(`${srv.baseUrl}/api/holds`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        eventId: SHOW_CATALOG[0].id,
        showtimeId: SHOW_CATALOG[0].showtimes[0].id,
        sessionId: 'sess-valid',
        seatIds: ['DOES-NOT-EXIST-Z99'],
      }),
    });
    assert.equal(badSeat.status, 400);

    const tooManySeats = await fetch(`${srv.baseUrl}/api/holds`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        eventId: SHOW_CATALOG[0].id,
        showtimeId: SHOW_CATALOG[0].showtimes[0].id,
        sessionId: 'sess-valid',
        seatIds: Array.from({ length: 9 }, (_, i) => `${SHOW_CATALOG[0].id}-A${i + 1}`),
      }),
    });
    assert.equal(tooManySeats.status, 400);

    const badJson = await fetch(`${srv.baseUrl}/api/holds`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: '{invalid json',
    });
    assert.equal(badJson.status, 400);
    const badJsonBody = await badJson.json();
    assert.equal(badJsonBody.code, 'VALIDATION_ERROR');

    const missingBooking = await fetch(`${srv.baseUrl}/api/bookings/SM-MISSING`, {
      headers: { 'X-Session-Id': 'sess-valid' },
    });
    assert.equal(missingBooking.status, 404);

    // Ensure direct DB creation helper remains cleanly testable
    const memDb = createSeatMapDatabase(':memory:');
    assert.equal(memDb.listVenues().length, 5);
    memDb.close();
  } finally {
    await srv.close();
  }
});

test('15. Session ownership authorization blocks cross-session read/cancel with 403', async () => {
  const srv = startEphemeralServer(':memory:');
  try {
    const show = SHOW_CATALOG[0];
    const showtimeId = show.showtimes[0].id;
    const seatId = `${show.id}-D3`;

    await fetch(`${srv.baseUrl}/api/holds`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-Session-Id': 'owner-sess' },
      body: JSON.stringify({
        eventId: show.id,
        showtimeId,
        sessionId: 'owner-sess',
        seatIds: [seatId],
      }),
    });

    const createdRes = await fetch(`${srv.baseUrl}/api/bookings`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-Session-Id': 'owner-sess' },
      body: JSON.stringify({
        eventId: show.id,
        showtimeId,
        sessionId: 'owner-sess',
        seatIds: [seatId],
        attendeeName: 'Owner User',
        attendeeEmail: 'owner@example.com',
        deliveryMethod: 'mobile_qr',
      }),
    });
    assert.equal(createdRes.status, 201);
    const { booking } = await createdRes.json();

    // Missing session on list -> 400 VALIDATION_ERROR
    const unauthList = await fetch(`${srv.baseUrl}/api/bookings`);
    assert.equal(unauthList.status, 400);

    // Other session sees empty list of bookings
    const otherListRes = await fetch(`${srv.baseUrl}/api/bookings`, {
      headers: { 'X-Session-Id': 'intruder-sess' },
    });
    assert.equal(otherListRes.status, 200);
    const otherListJson = await otherListRes.json();
    assert.equal(otherListJson.bookings.length, 0);

    // Other session attempting GET by ref -> 403 FORBIDDEN
    const crossRead = await fetch(
      `${srv.baseUrl}/api/bookings/${encodeURIComponent(booking.bookingRef)}`,
      { headers: { 'X-Session-Id': 'intruder-sess' } },
    );
    assert.equal(crossRead.status, 403);
    const crossReadJson = await crossRead.json();
    assert.equal(crossReadJson.code, 'FORBIDDEN');

    // Other session attempting CANCEL -> 403 FORBIDDEN
    const crossCancel = await fetch(
      `${srv.baseUrl}/api/bookings/${encodeURIComponent(booking.bookingRef)}/cancel`,
      {
        method: 'POST',
        headers: { 'X-Session-Id': 'intruder-sess' },
      },
    );
    assert.equal(crossCancel.status, 403);
    const crossCancelJson = await crossCancel.json();
    assert.equal(crossCancelJson.code, 'FORBIDDEN');
  } finally {
    await srv.close();
  }
});

test('16. Idempotency-Key replays confirmed booking cleanly without duplication', async () => {
  const srv = startEphemeralServer(':memory:');
  try {
    const show = SHOW_CATALOG[0];
    const showtimeId = show.showtimes[0].id;
    const seatId = `${show.id}-D4`;

    await fetch(`${srv.baseUrl}/api/holds`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-Session-Id': 'idem-sess' },
      body: JSON.stringify({
        eventId: show.id,
        showtimeId,
        sessionId: 'idem-sess',
        seatIds: [seatId],
      }),
    });

    const payload = {
      eventId: show.id,
      showtimeId,
      sessionId: 'idem-sess',
      seatIds: [seatId],
      attendeeName: 'Retry User',
      attendeeEmail: 'retry@example.com',
      deliveryMethod: 'mobile_qr',
    };

    const first = await fetch(`${srv.baseUrl}/api/bookings`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Session-Id': 'idem-sess',
        'Idempotency-Key': 'idem-key-123456',
      },
      body: JSON.stringify(payload),
    });
    assert.equal(first.status, 201);
    const firstJson = await first.json();
    assert.equal(firstJson.replayed, false);

    // Retry with same Idempotency-Key returns 200 and same bookingRef
    const second = await fetch(`${srv.baseUrl}/api/bookings`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Session-Id': 'idem-sess',
        'Idempotency-Key': 'idem-key-123456',
      },
      body: JSON.stringify(payload),
    });
    assert.equal(second.status, 200);
    const secondJson = await second.json();
    assert.equal(secondJson.replayed, true);
    assert.equal(secondJson.booking.bookingRef, firstJson.booking.bookingRef);
  } finally {
    await srv.close();
  }
});

test('17. Rate limiting returns 429 and security/CORS headers follow allowlist', async () => {
  const srv = startEphemeralServer(':memory:', {
    rateLimitMaxRequests: 2,
    rateLimitWindowMs: 60_000,
    allowedOrigins: ['https://trusted.example.com'],
  });
  try {
    const show = SHOW_CATALOG[0];
    const showtimeId = show.showtimes[0].id;

    // Security & CORS allowlist checks
    const allowedRes = await fetch(`${srv.baseUrl}/api/catalog`, {
      headers: { Origin: 'https://trusted.example.com' },
    });
    assert.equal(allowedRes.status, 200);
    assert.equal(allowedRes.headers.get('x-content-type-options'), 'nosniff');
    assert.equal(allowedRes.headers.get('x-powered-by'), null);
    assert.equal(
      allowedRes.headers.get('access-control-allow-origin'),
      'https://trusted.example.com',
    );

    const blockedRes = await fetch(`${srv.baseUrl}/api/catalog`, {
      headers: { Origin: 'https://evil.example.com' },
    });
    assert.equal(blockedRes.headers.get('access-control-allow-origin'), null);

    // Rate limit enforcement on 3rd mutation in same window
    const makeHold = (seatCode: string) =>
      fetch(`${srv.baseUrl}/api/holds`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'X-Session-Id': 'rl-sess' },
        body: JSON.stringify({
          eventId: show.id,
          showtimeId,
          sessionId: 'rl-sess',
          seatIds: [`${show.id}-${seatCode}`],
        }),
      });

    assert.equal((await makeHold('A3')).status, 200);
    assert.equal((await makeHold('A4')).status, 200);
    const limited = await makeHold('A5');
    assert.equal(limited.status, 429);
    assert.ok(limited.headers.get('retry-after'));
    const limitedBody = await limited.json();
    assert.equal(limitedBody.code, 'RATE_LIMITED');
  } finally {
    await srv.close();
  }
});

test('18. Reliability edge cases: control-char sanitization, blocked seats, and catalog metadata', async () => {
  const srv = startEphemeralServer(':memory:');
  try {
    const catalogRes = await fetch(`${srv.baseUrl}/api/catalog`);
    assert.equal(catalogRes.status, 200);
    const catalogJson = await catalogRes.json();
    assert.equal(catalogJson.shows.length, 22);
    for (const s of catalogJson.shows) {
      assert.equal(s.bookingType, 'cinema');
      assert.ok(
        typeof s.posterUrl === 'string' &&
          (s.posterUrl === '' || s.posterUrl.startsWith('/src/assets/images/')),
      );
      assert.ok(typeof s.genre === 'string' && s.genre.length > 0);
      assert.ok(typeof s.rating === 'string' && s.rating.length > 0);
      assert.ok(typeof s.releaseYear === 'number' && s.releaseYear > 1500);
      assert.ok(typeof s.director === 'string' && s.director.length > 0);
      assert.ok(Array.isArray(s.amenities) && s.amenities.length > 0);
    }

    const show = SHOW_CATALOG[0];
    const showtimeId = show.showtimes[0].id;
    const blockedSeat = show.seats.find((s) => s.defaultBlocked);
    assert.ok(blockedSeat);

    const holdBlocked = await fetch(`${srv.baseUrl}/api/holds`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-Session-Id': 'edge-sess' },
      body: JSON.stringify({
        eventId: show.id,
        showtimeId,
        sessionId: 'edge-sess',
        seatIds: [blockedSeat.id],
      }),
    });
    assert.equal(holdBlocked.status, 409);

    // Control characters in attendeeName are stripped safely
    const openSeat = `${show.id}-C8`;
    await fetch(`${srv.baseUrl}/api/holds`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-Session-Id': 'edge-sess' },
      body: JSON.stringify({
        eventId: show.id,
        showtimeId,
        sessionId: 'edge-sess',
        seatIds: [openSeat],
      }),
    });

    const bookClean = await fetch(`${srv.baseUrl}/api/bookings`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-Session-Id': 'edge-sess' },
      body: JSON.stringify({
        eventId: show.id,
        showtimeId,
        sessionId: 'edge-sess',
        seatIds: [openSeat],
        attendeeName: 'Alex\u0000\u0007 Rivera',
        attendeeEmail: 'alex@example.com',
        deliveryMethod: 'mobile_qr',
      }),
    });
    assert.equal(bookClean.status, 201);
    const cleanJson = await bookClean.json();
    assert.equal(cleanJson.booking.attendeeName, 'Alex Rivera');
  } finally {
    await srv.close();
  }
});

test('19. Live showtime availableSeats counts reflect holds, expiration, confirmation, and cancellation', async () => {
  let fakeNow = 1_700_000_000_000;
  const srv = startEphemeralServer(':memory:', {
    holdDurationMs: 5000,
    now: () => fakeNow,
  });
  try {
    const show = SHOW_CATALOG[0];
    const showtimeId = show.showtimes[0].id;
    const seat1 = `${show.id}-A3`;
    const seat2 = `${show.id}-A4`;

    const initialCatalogRes = await fetch(`${srv.baseUrl}/api/catalog`);
    assert.equal(initialCatalogRes.status, 200);
    const initialCatalog = await initialCatalogRes.json();
    const initialShow = initialCatalog.shows.find((s: { id: string }) => s.id === show.id);
    const initialSt = initialShow.showtimes.find((st: { id: string }) => st.id === showtimeId);
    const baselineOpen = initialSt.availableSeats;
    assert.equal(typeof baselineOpen, 'number');
    assert.ok(baselineOpen > 10);

    // Holding 2 seats decreases availableSeats by 2
    const holdRes = await fetch(`${srv.baseUrl}/api/holds`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-Session-Id': 'avail-sess' },
      body: JSON.stringify({
        eventId: show.id,
        showtimeId,
        sessionId: 'avail-sess',
        seatIds: [seat1, seat2],
      }),
    });
    assert.equal(holdRes.status, 200);

    const heldCatalog = await (await fetch(`${srv.baseUrl}/api/shows?bookingType=cinema`)).json();
    const heldSt = heldCatalog.shows
      .find((s: { id: string }) => s.id === show.id)
      .showtimes.find((st: { id: string }) => st.id === showtimeId);
    assert.equal(heldSt.availableSeats, baselineOpen - 2);

    // Expiring the hold restores availableSeats
    fakeNow += 6000;
    const expiredCatalog = await (await fetch(`${srv.baseUrl}/api/catalog`)).json();
    const expiredSt = expiredCatalog.shows
      .find((s: { id: string }) => s.id === show.id)
      .showtimes.find((st: { id: string }) => st.id === showtimeId);
    assert.equal(expiredSt.availableSeats, baselineOpen);

    // Re-hold & confirm booking keeps availableSeats decremented
    await fetch(`${srv.baseUrl}/api/holds`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-Session-Id': 'avail-sess' },
      body: JSON.stringify({
        eventId: show.id,
        showtimeId,
        sessionId: 'avail-sess',
        seatIds: [seat1, seat2],
      }),
    });
    const bookRes = await fetch(`${srv.baseUrl}/api/bookings`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-Session-Id': 'avail-sess' },
      body: JSON.stringify({
        eventId: show.id,
        showtimeId,
        sessionId: 'avail-sess',
        seatIds: [seat1, seat2],
        attendeeName: 'Taylor Quinn',
        attendeeEmail: 'taylor@example.com',
        deliveryMethod: 'mobile_qr',
      }),
    });
    assert.equal(bookRes.status, 201);
    const { booking } = await bookRes.json();

    const bookedCatalog = await (await fetch(`${srv.baseUrl}/api/catalog`)).json();
    const bookedSt = bookedCatalog.shows
      .find((s: { id: string }) => s.id === show.id)
      .showtimes.find((st: { id: string }) => st.id === showtimeId);
    assert.equal(bookedSt.availableSeats, baselineOpen - 2);

    // Cancelling booking restores availableSeats
    await fetch(`${srv.baseUrl}/api/bookings/${encodeURIComponent(booking.bookingRef)}/cancel`, {
      method: 'POST',
      headers: { 'X-Session-Id': 'avail-sess' },
    });
    const cancelledCatalog = await (await fetch(`${srv.baseUrl}/api/catalog`)).json();
    const cancelledSt = cancelledCatalog.shows
      .find((s: { id: string }) => s.id === show.id)
      .showtimes.find((st: { id: string }) => st.id === showtimeId);
    assert.equal(cancelledSt.availableSeats, baselineOpen);
  } finally {
    await srv.close();
  }
});

test('20. Seat Engine QA: quantities 1-6 across all cinema halls never bridge aisles or pick unavailable seats', () => {
  for (const [showId, hallSeats] of Object.entries(SHOW_HALL_SEATS)) {
    const byHall = new Map<string, SeatDefinition[]>();
    for (const s of hallSeats) {
      const hid = s.hallId ?? 'default';
      if (!byHall.has(hid)) byHall.set(hid, []);
      byHall.get(hid)!.push(s);
    }

    for (const [hallId, seatsInHall] of byHall.entries()) {
      const hallCfg = HALL_CATALOG[hallId];
      assert.ok(hallCfg, `Missing HALL_CATALOG entry for ${showId}::${hallId}`);

      const inventory: Record<string, SeatStatus> = {};
      for (const s of seatsInHall) {
        if (s.defaultBlocked) inventory[s.id] = 'blocked';
        else if (s.defaultBooked) inventory[s.id] = 'booked';
        else inventory[s.id] = 'available';
      }

      for (const qty of [1, 2, 3, 4, 5, 6]) {
        const res = recommendSeats({
          seats: seatsInHall,
          rows: hallCfg.rows,
          seatsPerRow: hallCfg.seatsPerRow,
          aisleAfterSeats: hallCfg.aisleAfterSeats,
          inventory,
          requestedCount: qty,
          categoryPreference: 'any',
          viewingPreference: 'center',
        });

        assert.equal(Boolean(res.isInvalidQuantity), false);
        if (res.bestGroup) {
          assert.equal(res.bestGroup.seats.length, qty);
          // Never pick unavailable seats
          for (const s of res.bestGroup.seats) {
            assert.equal(inventory[s.id], 'available');
          }
          // Contiguous numbers and same segment (no aisle gap crossed)
          const nums = res.bestGroup.seatNumbers;
          const segments = new Set(res.bestGroup.seats.map((s) => s.segmentIndex));
          assert.equal(segments.size, 1);
          for (let i = 1; i < nums.length; i++) {
            assert.equal(nums[i], nums[i - 1] + 1);
          }
        }
      }
    }
  }
});

test('21. Input Validation & Security QA: oversized seat arrays, invalid fields, and forged client totals', async () => {
  const srv = startEphemeralServer(':memory:');
  try {
    const show = SHOW_CATALOG[0];
    const showtimeId = show.showtimes[0].id;
    const validSeat = show.seats.find((s) => !s.defaultBooked && !s.defaultBlocked)!.id;

    // Oversized array of duplicate seatIds (> 50) rejected with 400 VALIDATION_ERROR
    const oversizedDuplicates = Array.from({ length: 55 }, () => validSeat);
    const oversizedHold = await fetch(`${srv.baseUrl}/api/holds`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-Session-Id': 'qa-sec-sess' },
      body: JSON.stringify({
        eventId: show.id,
        showtimeId,
        sessionId: 'qa-sec-sess',
        seatIds: oversizedDuplicates,
      }),
    });
    assert.equal(oversizedHold.status, 400);
    const oversizedHoldJson = await oversizedHold.json();
    assert.equal(oversizedHoldJson.code, 'VALIDATION_ERROR');

    // Non-array seatIds rejected with 400 on /api/holds
    for (const badSeatIds of ['not-an-array', null, 123]) {
      const res = await fetch(`${srv.baseUrl}/api/holds`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'X-Session-Id': 'qa-sec-sess' },
        body: JSON.stringify({
          eventId: show.id,
          showtimeId,
          sessionId: 'qa-sec-sess',
          seatIds: badSeatIds,
        }),
      });
      assert.equal(res.status, 400);
    }

    // Empty seatIds clears hold (200, expiresAt: null) on /api/holds, but is rejected with 400 on /api/bookings
    const emptyHold = await fetch(`${srv.baseUrl}/api/holds`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-Session-Id': 'qa-sec-sess' },
      body: JSON.stringify({
        eventId: show.id,
        showtimeId,
        sessionId: 'qa-sec-sess',
        seatIds: [],
      }),
    });
    assert.equal(emptyHold.status, 200);
    assert.equal((await emptyHold.json()).expiresAt, null);

    const emptyBooking = await fetch(`${srv.baseUrl}/api/bookings`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-Session-Id': 'qa-sec-sess' },
      body: JSON.stringify({
        eventId: show.id,
        showtimeId,
        sessionId: 'qa-sec-sess',
        seatIds: [],
        attendeeName: 'Valid User',
        attendeeEmail: 'qa@example.com',
        deliveryMethod: 'mobile_qr',
      }),
    });
    assert.equal(emptyBooking.status, 400);

    // Invalid sessionId rejected with 400
    const badSession = await fetch(`${srv.baseUrl}/api/holds`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        eventId: show.id,
        showtimeId,
        sessionId: 'bad',
        seatIds: [validSeat],
      }),
    });
    assert.equal(badSession.status, 400);

    // Hold valid seat (even with duplicate valid ID <= 50, deduplicated safely)
    const holdRes = await fetch(`${srv.baseUrl}/api/holds`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-Session-Id': 'qa-sec-sess' },
      body: JSON.stringify({
        eventId: show.id,
        showtimeId,
        sessionId: 'qa-sec-sess',
        seatIds: [validSeat, validSeat],
      }),
    });
    assert.equal(holdRes.status, 200);

    // Reject invalid attendeeName, invalid email, and invalid deliveryMethod
    const badName = await fetch(`${srv.baseUrl}/api/bookings`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-Session-Id': 'qa-sec-sess' },
      body: JSON.stringify({
        eventId: show.id,
        showtimeId,
        sessionId: 'qa-sec-sess',
        seatIds: [validSeat],
        attendeeName: 'A',
        attendeeEmail: 'qa@example.com',
        deliveryMethod: 'mobile_qr',
      }),
    });
    assert.equal(badName.status, 400);

    const badEmail = await fetch(`${srv.baseUrl}/api/bookings`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-Session-Id': 'qa-sec-sess' },
      body: JSON.stringify({
        eventId: show.id,
        showtimeId,
        sessionId: 'qa-sec-sess',
        seatIds: [validSeat],
        attendeeName: 'Valid User',
        attendeeEmail: 'not-an-email',
        deliveryMethod: 'mobile_qr',
      }),
    });
    assert.equal(badEmail.status, 400);

    const badDelivery = await fetch(`${srv.baseUrl}/api/bookings`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-Session-Id': 'qa-sec-sess' },
      body: JSON.stringify({
        eventId: show.id,
        showtimeId,
        sessionId: 'qa-sec-sess',
        seatIds: [validSeat],
        attendeeName: 'Valid User',
        attendeeEmail: 'qa@example.com',
        deliveryMethod: 'carrier_pigeon',
      }),
    });
    assert.equal(badDelivery.status, 400);

    // Server ignores any forged client pricing fields and computes canonical price
    const forgedConfirm = await fetch(`${srv.baseUrl}/api/bookings`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-Session-Id': 'qa-sec-sess' },
      body: JSON.stringify({
        eventId: show.id,
        showtimeId,
        sessionId: 'qa-sec-sess',
        seatIds: [validSeat],
        attendeeName: 'Valid User',
        attendeeEmail: 'qa@example.com',
        deliveryMethod: 'mobile_qr',
        subtotal: 0.01,
        serviceFee: 0,
        total: 0.01,
      }),
    });
    assert.equal(forgedConfirm.status, 201);
    const confirmedJson = await forgedConfirm.json();
    assert.ok(confirmedJson.booking.total > 1);
    assert.equal(
      confirmedJson.booking.total,
      confirmedJson.booking.subtotal + confirmedJson.booking.serviceFee,
    );
  } finally {
    await srv.close();
  }
});

test('22. Demo reset releases active temporary holds while strictly preserving real user bookings and seeded allocations', async () => {
  const srv = startEphemeralServer(':memory:');
  try {
    const cinemaShow = SHOW_CATALOG[0];
    const cinemaSt = cinemaShow.showtimes[0].id;
    const openSeats = cinemaShow.seats.filter((s) => !s.defaultBooked && !s.defaultBlocked);
    const bookedSeat = openSeats[0].id;
    const heldSeat = openSeats[1].id;

    // 1. Complete a real user booking (is_seed = 0)
    const holdBookRes = await fetch(`${srv.baseUrl}/api/holds`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-Session-Id': 'demo-user-1' },
      body: JSON.stringify({
        eventId: cinemaShow.id,
        showtimeId: cinemaSt,
        sessionId: 'demo-user-1',
        seatIds: [bookedSeat],
      }),
    });
    assert.equal(holdBookRes.status, 200);

    const confirmRes = await fetch(`${srv.baseUrl}/api/bookings`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-Session-Id': 'demo-user-1' },
      body: JSON.stringify({
        eventId: cinemaShow.id,
        showtimeId: cinemaSt,
        sessionId: 'demo-user-1',
        seatIds: [bookedSeat],
        attendeeName: 'Demo Presenter',
        attendeeEmail: 'presenter@example.com',
        deliveryMethod: 'mobile_qr',
      }),
    });
    assert.equal(confirmRes.status, 201);
    const { booking } = await confirmRes.json();

    // 2. Create an uncommitted hold for a second seat in the same session
    const holdExtraRes = await fetch(`${srv.baseUrl}/api/holds`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-Session-Id': 'demo-user-1' },
      body: JSON.stringify({
        eventId: cinemaShow.id,
        showtimeId: cinemaSt,
        sessionId: 'demo-user-1',
        seatIds: [heldSeat],
      }),
    });
    assert.equal(holdExtraRes.status, 200);

    // 3. Trigger /api/demo/reset
    const resetRes = await fetch(`${srv.baseUrl}/api/demo/reset`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-Session-Id': 'demo-user-1' },
      body: JSON.stringify({ sessionId: 'demo-user-1' }),
    });
    assert.equal(resetRes.status, 200);
    const resetJson = await resetRes.json();
    assert.equal(resetJson.ok, true);
    assert.ok(resetJson.releasedHoldsCount >= 1);
    assert.equal(resetJson.preservedUserBookingsCount, 1);

    // 4. Temporary hold is freed while user booking & seeded baseline seats remain booked
    const invRes = await fetch(
      `${srv.baseUrl}/api/showtimes/${cinemaShow.id}/${cinemaSt}/seats?sessionId=viewer-2`,
    );
    const invJson = await invRes.json();
    const bookedObj = invJson.seats.find((s: { id: string }) => s.id === bookedSeat);
    const freedObj = invJson.seats.find((s: { id: string }) => s.id === heldSeat);
    const seedSeatId = cinemaShow.seats.find((s) => s.defaultBooked)!.id;
    const seedSeatObj = invJson.seats.find((s: { id: string }) => s.id === seedSeatId);
    assert.equal(bookedObj.status, 'booked');
    assert.equal(freedObj.status, 'available');
    assert.equal(seedSeatObj.status, 'booked');

    // 5. Real user booking remains retrievable in My Bookings history
    const listRes = await fetch(`${srv.baseUrl}/api/bookings`, {
      headers: { 'X-Session-Id': 'demo-user-1' },
    });
    const listJson = await listRes.json();
    assert.equal(listJson.bookings.length, 1);
    assert.equal(listJson.bookings[0].bookingRef, booking.bookingRef);
  } finally {
    await srv.close();
  }
});

test('23. Multi-cinema and multi-screen inventory, geometry, pricing, and venue booking isolation', async () => {
  const srv = startEphemeralServer(':memory:');
  try {
    // 1. Same movie (Dune) screens on Dolby Atmos (8x14 = 112 seats) at Grand Lumière and Laser IMAX (10x16 = 160 seats) at Harborview Seattle
    const dolbyRes = await fetch(
      `${srv.baseUrl}/api/showtimes/cinema-dune-imax/sat-1630/seats?sessionId=multi-sess`,
    );
    assert.equal(dolbyRes.status, 200);
    const dolbyJson = await dolbyRes.json();
    assert.equal(dolbyJson.seats.length, 112);
    assert.equal(dolbyJson.hall.venueName, 'Grand Lumière Multiplex');
    assert.equal(dolbyJson.hall.seatsPerRow, 14);
    assert.equal(dolbyJson.hall.standardPrice, 16);

    const seattleRes = await fetch(
      `${srv.baseUrl}/api/showtimes/cinema-dune-imax/sat-2015-sea/seats?sessionId=multi-sess`,
    );
    assert.equal(seattleRes.status, 200);
    const seattleJson = await seattleRes.json();
    assert.equal(seattleJson.seats.length, 160);
    assert.equal(seattleJson.hall.venueName, 'Harborview Cinema Seattle');
    assert.equal(seattleJson.hall.seatsPerRow, 16);
    assert.equal(seattleJson.hall.standardPrice, 18);

    // 2. Book a seat at Harborview Seattle whose seat code is also open at SF IMAX
    const sfImaxBefore = await (
      await fetch(
        `${srv.baseUrl}/api/showtimes/cinema-dune-imax/fri-1915/seats?sessionId=viewer`,
      )
    ).json();
    const sfOpenCodes = new Set(
      sfImaxBefore.seats
        .filter((s: { status: string }) => s.status === 'available')
        .map((s: { code: string }) => s.code),
    );
    const openSeattleSeat = seattleJson.seats.find(
      (s: { status: string; code: string }) =>
        s.status === 'available' && sfOpenCodes.has(s.code),
    );
    assert.ok(openSeattleSeat);

    const holdRes = await fetch(`${srv.baseUrl}/api/holds`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-Session-Id': 'multi-sess' },
      body: JSON.stringify({
        eventId: 'cinema-dune-imax',
        showtimeId: 'sat-2015-sea',
        sessionId: 'multi-sess',
        seatIds: [openSeattleSeat.id],
      }),
    });
    assert.equal(holdRes.status, 200);

    const bookRes = await fetch(`${srv.baseUrl}/api/bookings`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-Session-Id': 'multi-sess' },
      body: JSON.stringify({
        eventId: 'cinema-dune-imax',
        showtimeId: 'sat-2015-sea',
        sessionId: 'multi-sess',
        seatIds: [openSeattleSeat.id],
        attendeeName: 'Seattle Patron',
        attendeeEmail: 'seattle@example.com',
        deliveryMethod: 'mobile_qr',
      }),
    });
    assert.equal(bookRes.status, 201);
    const { booking } = await bookRes.json();
    assert.equal(booking.venueName, 'Harborview Cinema Seattle');
    assert.equal(booking.auditoriumName, 'Harbor IMAX');

    // 3. Verify San Francisco IMAX screen remains completely independent for that same seat code
    const sfImaxAfter = await (
      await fetch(
        `${srv.baseUrl}/api/showtimes/cinema-dune-imax/fri-1915/seats?sessionId=viewer`,
      )
    ).json();
    const sfSameCode = sfImaxAfter.seats.find(
      (s: { code: string }) => s.code === openSeattleSeat.code,
    );
    assert.equal(sfSameCode.status, 'available');
  } finally {
    await srv.close();
  }
});

test('24. Scope enforcement rejects non-cinema categories and handles Coming Soon titles cleanly', async () => {
  const srv = startEphemeralServer(':memory:');
  try {
    // Non-cinema categories rejected
    for (const nonMovie of ['event', 'theatre', 'sports', 'concert']) {
      const rejected = await fetch(`${srv.baseUrl}/api/shows?bookingType=${nonMovie}`);
      assert.equal(rejected.status, 400);
      const errBody = await rejected.json();
      assert.equal(errBody.code, 'VALIDATION_ERROR');
    }

    // Now Showing vs Coming Soon filters
    const nowRes = await fetch(
      `${srv.baseUrl}/api/shows?bookingType=cinema&releaseStatus=now_showing`,
    );
    assert.equal(nowRes.status, 200);
    const nowJson = await nowRes.json();
    assert.equal(nowJson.shows.length, 18);
    assert.ok(nowJson.shows.every((s: { showtimes: unknown[] }) => s.showtimes.length > 0));

    const soonRes = await fetch(
      `${srv.baseUrl}/api/shows?bookingType=cinema&releaseStatus=coming_soon`,
    );
    assert.equal(soonRes.status, 200);
    const soonJson = await soonRes.json();
    assert.equal(soonJson.shows.length, 4);
    assert.ok(soonJson.shows.every((s: { showtimes: unknown[] }) => s.showtimes.length === 0));

    // Coming Soon titles cannot open non-existent seat maps
    const soonSeats = await fetch(
      `${srv.baseUrl}/api/showtimes/cinema-seven-samurai/fri-1915/seats`,
    );
    assert.equal(soonSeats.status, 404);
  } finally {
    await srv.close();
  }
});

test('25. Non-destructive SQLite migration upgrades legacy schema while preserving real user bookings', async () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'seatmap-migrate-'));
  const dbFile = path.join(tmpDir, 'legacy.db');

  try {
    // Seed a legacy pre-Stage-11 schema containing a real user booking (is_seed = 0)
    const legacy = new DatabaseSync(dbFile);
    legacy.exec(`
      CREATE TABLE venues (
        id TEXT PRIMARY KEY,
        name TEXT NOT NULL,
        city TEXT NOT NULL,
        booking_type TEXT NOT NULL CHECK (booking_type IN ('cinema', 'theatre', 'event')),
        booking_type_label TEXT NOT NULL
      );
      CREATE TABLE halls (
        id TEXT PRIMARY KEY,
        venue_id TEXT NOT NULL REFERENCES venues(id) ON DELETE CASCADE,
        name TEXT NOT NULL,
        screen_label TEXT NOT NULL,
        rows_json TEXT NOT NULL,
        seats_per_row INTEGER NOT NULL CHECK (seats_per_row > 0),
        aisle_after_json TEXT NOT NULL
      );
      CREATE TABLE shows (
        id TEXT PRIMARY KEY,
        venue_id TEXT NOT NULL REFERENCES venues(id) ON DELETE CASCADE,
        booking_type TEXT NOT NULL CHECK (booking_type IN ('cinema', 'theatre', 'event')),
        booking_type_label TEXT NOT NULL,
        title TEXT NOT NULL,
        subtitle TEXT NOT NULL,
        description TEXT NOT NULL DEFAULT '',
        genre TEXT NOT NULL DEFAULT '',
        language TEXT NOT NULL DEFAULT 'English',
        rating TEXT NOT NULL DEFAULT 'All Ages',
        duration_label TEXT NOT NULL,
        poster_url TEXT NOT NULL DEFAULT '',
        amenities_json TEXT NOT NULL DEFAULT '[]',
        aisle_after_json TEXT NOT NULL,
        rows_json TEXT NOT NULL,
        seats_per_row INTEGER NOT NULL CHECK (seats_per_row > 0),
        standard_price REAL NOT NULL CHECK (standard_price >= 0),
        premium_price REAL NOT NULL CHECK (premium_price >= 0),
        accessible_price REAL NOT NULL CHECK (accessible_price >= 0)
      );
      CREATE TABLE showtimes (
        id TEXT PRIMARY KEY,
        show_id TEXT NOT NULL REFERENCES shows(id) ON DELETE CASCADE,
        hall_id TEXT NOT NULL REFERENCES halls(id) ON DELETE CASCADE,
        showtime_code TEXT NOT NULL,
        date_iso TEXT NOT NULL,
        date_label TEXT NOT NULL,
        time_label TEXT NOT NULL,
        UNIQUE (show_id, showtime_code)
      );
      CREATE TABLE seats (
        id TEXT PRIMARY KEY,
        show_id TEXT NOT NULL REFERENCES shows(id) ON DELETE CASCADE,
        hall_id TEXT NOT NULL REFERENCES halls(id) ON DELETE CASCADE,
        row_label TEXT NOT NULL,
        row_index INTEGER NOT NULL CHECK (row_index >= 0),
        seat_number INTEGER NOT NULL CHECK (seat_number > 0),
        code TEXT NOT NULL,
        segment_index INTEGER NOT NULL CHECK (segment_index >= 0),
        aisle_left INTEGER NOT NULL CHECK (aisle_left IN (0, 1)),
        aisle_right INTEGER NOT NULL CHECK (aisle_right IN (0, 1)),
        category TEXT NOT NULL CHECK (category IN ('standard', 'premium', 'accessible')),
        price REAL NOT NULL CHECK (price >= 0),
        accessible INTEGER NOT NULL CHECK (accessible IN (0, 1)),
        is_blocked INTEGER NOT NULL DEFAULT 0 CHECK (is_blocked IN (0, 1)),
        UNIQUE (show_id, row_label, seat_number)
      );
      CREATE TABLE seat_holds (
        showtime_id TEXT NOT NULL REFERENCES showtimes(id) ON DELETE CASCADE,
        seat_id TEXT NOT NULL REFERENCES seats(id) ON DELETE CASCADE,
        session_id TEXT NOT NULL,
        created_at INTEGER NOT NULL,
        expires_at INTEGER NOT NULL,
        PRIMARY KEY (showtime_id, seat_id)
      );
      CREATE TABLE bookings (
        booking_ref TEXT PRIMARY KEY,
        showtime_id TEXT NOT NULL REFERENCES showtimes(id),
        session_id TEXT NOT NULL,
        idempotency_key TEXT,
        attendee_name TEXT NOT NULL,
        attendee_email TEXT NOT NULL,
        attendee_phone TEXT NOT NULL,
        delivery_method TEXT NOT NULL CHECK (delivery_method IN ('mobile_qr', 'will_call')),
        payment_summary TEXT NOT NULL,
        subtotal REAL NOT NULL CHECK (subtotal >= 0),
        service_fee REAL NOT NULL CHECK (service_fee >= 0),
        total REAL NOT NULL CHECK (total >= 0),
        status TEXT NOT NULL DEFAULT 'CONFIRMED' CHECK (status IN ('CONFIRMED', 'CANCELLED')),
        is_seed INTEGER NOT NULL DEFAULT 0 CHECK (is_seed IN (0, 1)),
        created_at TEXT NOT NULL,
        cancelled_at TEXT
      );
      CREATE TABLE booking_seats (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        booking_ref TEXT NOT NULL REFERENCES bookings(booking_ref) ON DELETE CASCADE,
        showtime_id TEXT NOT NULL REFERENCES showtimes(id),
        seat_id TEXT NOT NULL REFERENCES seats(id),
        price REAL NOT NULL CHECK (price >= 0),
        status TEXT NOT NULL DEFAULT 'ACTIVE' CHECK (status IN ('ACTIVE', 'RELEASED'))
      );

      INSERT INTO venues VALUES ('lumiere-downtown', 'Grand Lumière Multiplex', 'San Francisco, CA', 'cinema', 'Cinema');
      INSERT INTO halls VALUES ('lumiere-downtown__laser-imax', 'lumiere-downtown', 'Auditorium 1 · Laser IMAX', 'IMAX CURVED SCREEN', '["A"]', 16, '[4,12]');
      INSERT INTO shows VALUES ('cinema-dune-imax', 'lumiere-downtown', 'cinema', 'Cinema', 'Dune', 'Sub', 'Desc', 'Sci-Fi', 'English', 'PG-13', '2h', '/img.jpg', '[]', '[4,12]', '["A"]', 16, 17, 25, 17);
      INSERT INTO showtimes VALUES ('cinema-dune-imax::fri-1915', 'cinema-dune-imax', 'lumiere-downtown__laser-imax', 'fri-1915', '2026-12-04', 'Fri, Dec 4', '7:15 PM');
      INSERT INTO seats VALUES ('cinema-dune-imax-A1', 'cinema-dune-imax', 'lumiere-downtown__laser-imax', 'A', 0, 1, 'A1', 0, 0, 0, 'accessible', 17, 1, 0);
      INSERT INTO bookings VALUES ('SM-LEGACY1', 'cinema-dune-imax::fri-1915', 'legacy-sess', NULL, 'Legacy Customer', 'legacy@example.com', '', 'mobile_qr', 'Card 4242', 17, 1.36, 18.36, 'CONFIRMED', 0, '2026-12-01T00:00:00Z', NULL);
      INSERT INTO booking_seats VALUES (1, 'SM-LEGACY1', 'cinema-dune-imax::fri-1915', 'cinema-dune-imax-A1', 17, 'ACTIVE');
    `);
    legacy.close();

    // Open migrated DB via createSeatMapDatabase
    const migrated = createSeatMapDatabase(dbFile);
    try {
      const bookings = migrated.listBookings({ sessionId: 'legacy-sess' });
      assert.equal(bookings.length, 1);
      assert.equal(bookings[0].bookingRef, 'SM-LEGACY1');
      assert.equal(bookings[0].seats[0].id, 'cinema-dune-imax-A1');

      // Verify both Primary Hall and Dolby Atmos Hall seats exist simultaneously for cinema-dune-imax
      const invDolby = migrated.getShowtimeInventory(
        'cinema-dune-imax',
        'sat-1630',
        'check-sess',
      );
      assert.equal(invDolby.seats.length, 112);
      assert.equal(invDolby.hall.seatsPerRow, 14);
    } finally {
      migrated.close();
    }
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test('26. Ecosystem verification: 6 movies across 5 cinemas and 4 cities map cleanly to exact screen inventories and bookings', async () => {
  const srv = startEphemeralServer(':memory:');
  try {
    const venuesJson = await (await fetch(`${srv.baseUrl}/api/venues`)).json();
    const cinemaVenues = venuesJson.venues.filter(
      (v: { bookingType: string }) => v.bookingType === 'cinema',
    );
    assert.equal(cinemaVenues.length, 5);
    for (const v of cinemaVenues) {
      assert.ok(Array.isArray(v.amenities) && v.amenities.length > 0);
      assert.ok(Array.isArray(v.halls) && v.halls.length >= 2);
    }

    const scenarios = [
      {
        eventId: 'cinema-dune-imax',
        showtimeId: 'sun-1945-nyc',
        expectedVenue: 'Lincoln Square Cinema',
        expectedCity: 'New York, NY',
        expectedSeats: 160,
        expectedStdPrice: 19,
      },
      {
        eventId: 'cinema-oppenheimer',
        showtimeId: 'sat-1930-chi',
        expectedVenue: 'Metroplex Cinema Chicago',
        expectedCity: 'Chicago, IL',
        expectedSeats: 160,
        expectedStdPrice: 17,
      },
      {
        eventId: 'cinema-parasite',
        showtimeId: 'fri-1945',
        expectedVenue: 'Apollo Screening House',
        expectedCity: 'San Francisco, CA',
        expectedSeats: 126,
        expectedStdPrice: 15,
      },
      {
        eventId: 'cinema-past-lives',
        showtimeId: 'fri-1900',
        expectedVenue: 'Apollo Screening House',
        expectedCity: 'San Francisco, CA',
        expectedSeats: 72,
        expectedStdPrice: 15,
      },
      {
        eventId: 'cinema-blade-runner-2049',
        showtimeId: 'fri-2100-sea',
        expectedVenue: 'Harborview Cinema Seattle',
        expectedCity: 'Seattle, WA',
        expectedSeats: 160,
        expectedStdPrice: 18,
      },
      {
        eventId: 'cinema-eeaao',
        showtimeId: 'fri-2045-sf',
        expectedVenue: 'Grand Lumière Multiplex',
        expectedCity: 'San Francisco, CA',
        expectedSeats: 112,
        expectedStdPrice: 16,
      },
    ];

    for (let i = 0; i < scenarios.length; i++) {
      const sc = scenarios[i];
      const sessionId = `eco-sess-${i}`;
      const invRes = await fetch(
        `${srv.baseUrl}/api/showtimes/${sc.eventId}/${sc.showtimeId}/seats?sessionId=${sessionId}`,
      );
      assert.equal(invRes.status, 200);
      const inv = await invRes.json();
      assert.equal(inv.hall.venueName, sc.expectedVenue);
      assert.equal(inv.hall.city, sc.expectedCity);
      assert.equal(inv.seats.length, sc.expectedSeats);
      assert.equal(inv.hall.standardPrice, sc.expectedStdPrice);

      const openSeat = inv.seats.find(
        (s: { status: string; category: string }) =>
          s.status === 'available' && s.category === 'standard',
      );
      assert.ok(openSeat, `No open standard seat for ${sc.eventId}::${sc.showtimeId}`);

      const holdRes = await fetch(`${srv.baseUrl}/api/holds`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'X-Session-Id': sessionId },
        body: JSON.stringify({
          eventId: sc.eventId,
          showtimeId: sc.showtimeId,
          sessionId,
          seatIds: [openSeat.id],
        }),
      });
      assert.equal(holdRes.status, 200);

      const bookRes = await fetch(`${srv.baseUrl}/api/bookings`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'X-Session-Id': sessionId },
        body: JSON.stringify({
          eventId: sc.eventId,
          showtimeId: sc.showtimeId,
          sessionId,
          seatIds: [openSeat.id],
          attendeeName: `Patron ${i}`,
          attendeeEmail: `patron${i}@example.com`,
          deliveryMethod: 'mobile_qr',
        }),
      });
      assert.equal(bookRes.status, 201);
      const { booking } = await bookRes.json();
      assert.equal(booking.venueName, sc.expectedVenue);
      assert.equal(booking.subtotal, sc.expectedStdPrice);
    }
  } finally {
    await srv.close();
  }
});

test('27. Deployment readiness: /api/health SQLite ping, SEATMAP_DB_PATH, APP_URL CORS, and movie-only UI/route check', async () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'seatmap-deploy-'));
  const customDbPath = path.join(tmpDir, 'prod-seatmap.db');
  const prevDbEnv = process.env.SEATMAP_DB_PATH;
  const prevAppUrl = process.env.APP_URL;

  process.env.SEATMAP_DB_PATH = customDbPath;
  process.env.APP_URL = 'https://cinema.seatmap.example/app';

  const { app, db } = createApp();
  const server = app.listen(0);
  const addr = server.address();
  const port = typeof addr === 'object' && addr ? addr.port : 0;
  const baseUrl = `http://127.0.0.1:${port}`;

  try {
    // Health endpoint verifies live SQLite ping
    const healthRes = await fetch(`${baseUrl}/api/health`);
    assert.equal(healthRes.status, 200);
    const healthJson = await healthRes.json();
    assert.equal(healthJson.ok, true);
    assert.equal(healthJson.database, 'sqlite');
    assert.equal(healthJson.status, 'ready');

    // SEATMAP_DB_PATH created the SQLite database at the configured custom disk path
    assert.equal(fs.existsSync(customDbPath), true);

    // APP_URL origin is admitted to CORS allowlist while arbitrary origins stay blocked
    const appOriginRes = await fetch(`${baseUrl}/api/catalog`, {
      headers: { Origin: 'https://cinema.seatmap.example' },
    });
    assert.equal(
      appOriginRes.headers.get('access-control-allow-origin'),
      'https://cinema.seatmap.example',
    );
    const evilOriginRes = await fetch(`${baseUrl}/api/catalog`, {
      headers: { Origin: 'https://untrusted.example' },
    });
    assert.equal(evilOriginRes.headers.get('access-control-allow-origin'), null);

    // UI source files no longer contain CinemasView, Popular Cinemas, or Theatre navigation/sections
    const topBarSrc = fs.readFileSync(path.resolve(process.cwd(), 'src/components/TopBar.tsx'), 'utf8');
    const homeSrc = fs.readFileSync(path.resolve(process.cwd(), 'src/components/HomeView.tsx'), 'utf8');
    const appSrc = fs.readFileSync(path.resolve(process.cwd(), 'src/App.tsx'), 'utf8');
    assert.equal(fs.existsSync(path.resolve(process.cwd(), 'src/components/CinemasView.tsx')), false);
    assert.equal(topBarSrc.includes('Cinemas'), false);
    assert.equal(topBarSrc.includes('Theatre'), false);
    assert.equal(homeSrc.includes('Popular Cinemas'), false);
    assert.equal(homeSrc.includes('Theatre & Stage'), false);
    assert.equal(appSrc.includes('CinemasView'), false);
  } finally {
    await new Promise<void>((resolve) => {
      server.close(() => {
        db.close();
        resolve();
      });
    });
    if (prevDbEnv === undefined) delete process.env.SEATMAP_DB_PATH;
    else process.env.SEATMAP_DB_PATH = prevDbEnv;
    if (prevAppUrl === undefined) delete process.env.APP_URL;
    else process.env.APP_URL = prevAppUrl;
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test('28. Vercel compatibility: vercel.json SPA rewrite/headers, CORS origin normalization, and direct URL route parsing', async () => {
  const vercelRaw = fs.readFileSync(path.resolve(process.cwd(), 'vercel.json'), 'utf8');
  const vercelCfg = JSON.parse(vercelRaw) as {
    framework: string;
    buildCommand: string;
    outputDirectory: string;
    rewrites: Array<{ source: string; destination: string }>;
    headers: Array<{ source: string; headers: Array<{ key: string; value: string }> }>;
  };

  assert.equal(vercelCfg.framework, 'vite');
  assert.equal(vercelCfg.buildCommand, 'npm run build');
  assert.equal(vercelCfg.outputDirectory, 'dist');
  assert.equal(vercelCfg.rewrites.length, 1);
  assert.equal(vercelCfg.rewrites[0].source, '/((?!api/).*)');
  assert.equal(vercelCfg.rewrites[0].destination, '/index.html');

  // Verify trailing slash in ALLOWED_ORIGIN still matches exact browser Origin header
  const prevAllowed = process.env.ALLOWED_ORIGIN;
  process.env.ALLOWED_ORIGIN = 'https://seatmap-frontend.vercel.app/, https://preview.seatmap.vercel.app';
  const srv = startEphemeralServer(':memory:');
  try {
    const corsOk = await fetch(`${srv.baseUrl}/api/health`, {
      headers: { Origin: 'https://seatmap-frontend.vercel.app' },
    });
    assert.equal(corsOk.status, 200);
    assert.equal(
      corsOk.headers.get('access-control-allow-origin'),
      'https://seatmap-frontend.vercel.app',
    );
  } finally {
    await srv.close();
    if (prevAllowed === undefined) delete process.env.ALLOWED_ORIGIN;
    else process.env.ALLOWED_ORIGIN = prevAllowed;
  }

  // Verify URL route syncing & popstate listener exist in App.tsx
  const appSrc = fs.readFileSync(path.resolve(process.cwd(), 'src/App.tsx'), 'utf8');
  assert.ok(appSrc.includes('parseLocationRoute'));
  assert.ok(appSrc.includes('buildRoutePath'));
  assert.ok(appSrc.includes('popstate'));
});
