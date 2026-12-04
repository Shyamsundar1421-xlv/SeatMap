# Security Summary

**Reviewed Files**: 15 (`server.ts`, `server/db.ts`, `src/utils/api.ts`, `src/engine/seatRecommendation.ts`, `src/data/catalog.ts`, `src/App.tsx`, `.env.example`, and all UI view components)
**Issues Resolved**: 7

### Issues Resolved
| Area | File | Line | What Was Happening | Impact | Status | How It Was Fixed |
|---|---|---|---|---|---|---|
| Cross-Session Booking Access | `server/db.ts` | 1906–1986 | Booking list, lookup by reference, and cancellation did not enforce caller `sessionId` ownership. | High | Fixed | Scoped `listBookings` strictly to `b.session_id = ?` and enforced `session_id === cleanSession` (`403 FORBIDDEN`) on `getBookingByRef` and `cancelBooking`. |
| Unauthenticated / Spoofed Session Formats | `server/db.ts` | 1280–1296 | Arbitrary strings or overly short values could be used as `sessionId` headers/parameters. | Medium | Fixed | Added `validateSessionId` requiring 4–128 `[A-Za-z0-9_-]` characters on all inventory, hold, booking, and cancel paths. |
| Duplicate Submit / Replay Race | `server/db.ts` | 391–395, 1600–1630 | Retried checkout confirmations could fail with `409` or conflict during transient network retries. | Medium | Fixed | Added unique partial index `idx_bookings_idempotency` on `(session_id, idempotency_key)` and transactional replay response (`200`) returning the committed booking. |
| Booking Mutation Flooding & Proxy IP Handling | `server.ts` | 57–93, 130, 275, 324 | Booking holds, releases, confirmations, and cancellations had no rate throttling and did not honor reverse-proxy `X-Forwarded-For` headers in hosted environments. | Medium | Fixed | Added sliding-window `bookingMutationLimiter` (`429 RATE_LIMITED` + `Retry-After`) and enabled `app.set('trust proxy', 1)` for hosted proxies. |
| Permissive Headers, CORS Origin & Static Serving | `server.ts` | 94–155, 520–565 | `X-Powered-By` was enabled, `APP_URL` was not wired into CORS origin parsing, and missing/non-hashed static cache rules could serve stale `index.html`. | Low | Fixed | Disabled `x-powered-by`, added security headers, parsed `APP_URL` + `ALLOWED_ORIGIN` strictly into CORS allowlist, verified `/api/health` SQLite ping, and set `no-cache` on `index.html`. |
| Unscoped Category Query Parameter | `server.ts` / `server/db.ts` | 175–183 / 920–1270 | `GET /api/shows` accepted non-cinema categories (`theatre`) even after SeatMap narrowed to cinema movies only. | Low | Fixed | Scoped `listVenues`, `listShows`, `loadShowFromDb`, and `resolveShowAndShowtime` to `booking_type = 'cinema'` and rejected non-cinema `bookingType` queries with `400 VALIDATION_ERROR`. |
| Missing Env Path Support for Persistent Disk | `server/db.ts` / `server.ts` | 196 / 121 | Server always wrote SQLite to `./data/seatmap.db`, risking ephemeral data loss on container deploys with mounted disks. | Medium | Fixed | Added `SEATMAP_DB_PATH` env var support across `server.ts` and `server/db.ts`, documented in `.env.example` and `DEPLOYMENT.md`. |

### Safeguards Verified
| Area | File | How It's Protected |
|---|---|---|
| Parameterized SQL Queries | `server/db.ts` | All dynamic runtime filters (`sessionId`, `email`, `bookingRef`, `showId`, `showtimeCode`, `seatIds`) use prepared `?` bound parameters with zero string interpolation. |
| Atomic Double-Booking Prevention | `server/db.ts` | Reservations wrap `BEGIN IMMEDIATE` transactions paired with SQLite partial unique index `idx_booking_seats_active_unique` on `(showtime_id, seat_id) WHERE status = 'ACTIVE'`. |
| Server-Authoritative Pricing | `server/db.ts` | `confirmBooking` reads seat prices from the database (`shows`/`seats`) and computes subtotal, 8% service fee, and total server-side, ignoring client price input. |
| Safe Rendering | `src/components/*.tsx` | React text bindings are used throughout; no raw HTML injection sinks (`dangerouslySetInnerHTML`, `innerHTML`) exist in the application. |
| Payment & Secret Isolation | `src/components/CheckoutView.tsx` / `.env.example` | Full card digits and CVC remain in form memory only (`paymentSummary` carries masked text only); zero secrets exist in frontend `VITE_*` variables or client bundles. |

### Explicit Scope Limitation
- SeatMap uses client-generated `sessionId` scoping stored in `localStorage` rather than password-based or OAuth login authentication. Any party who obtains another user's `sessionId` could query or cancel that session's bookings; full multi-tenant accounts would require signed HTTP-only cookies or OAuth verification.
- Single-instance SQLite (`node:sqlite` + WAL) and in-memory rate limiting require a stateful host with persistent disk (`SEATMAP_DB_PATH`); horizontal multi-instance scaling would require PostgreSQL and a shared rate-limit store.

---

## PoC Verification

### 1. Cross-Session Booking Read & Cancellation

#### Summary
| Field | Value |
|---|---|
| Issue Type | Missing Session Ownership Check |
| Impact | High |
| Affected File | `server/db.ts:1527–1578` |
| Test Scenario | `GET /api/bookings/:bookingRef` and `POST /api/bookings/:bookingRef/cancel` with `X-Session-Id: intruder-sess` targeting a booking owned by `owner-sess` |

#### How It Was Fixed
`getBookingByRef` and `cancelBooking` now compare the database row's `session_id` against the caller's validated `sessionId` from `X-Session-Id` / query / body, throwing `ForbiddenError` (`403 FORBIDDEN`) on mismatch.

#### Step-by-Step Trace
| Step | What Happens in the Code | Outcome |
|---|---|---|
| 1 | `intruder-sess` sends `GET /api/bookings/SM-...` with `X-Session-Id: intruder-sess` | `extractCallerSessionId` extracts `intruder-sess` (`server.ts:402`) |
| 2 | `getBookingByRef` runs `validateSessionId` and fetches booking row | Row found with `session_id = 'owner-sess'` (`server/db.ts:1533–1537`) |
| 3 | Ownership check evaluates `row.session_id !== cleanSession` | Throws `ForbiddenError` mapped to HTTP `403` (`server/db.ts:1542–1544`) |

#### Conclusion
**Fix Verified** — Cross-session reads and cancellations are blocked with HTTP `403 FORBIDDEN` (covered by integration test 15 in `tests/seatmap.test.ts`).

---

### 2. Rate Limiting on Booking Mutations

#### Summary
| Field | Value |
|---|---|
| Issue Type | Unthrottled Booking Mutations |
| Impact | Medium |
| Affected File | `server.ts:57–93, 238` |
| Test Scenario | Sending repeated `POST /api/holds` requests above the configured per-window cap (`rateLimitMaxRequests: 2`) |

#### How It Was Fixed
Added a sliding-window per-session/IP limiter middleware (`bookingMutationLimiter`) on `POST /api/holds`, `DELETE /api/holds`, `POST /api/bookings`, and `POST /api/bookings/:bookingRef/cancel`.

#### Step-by-Step Trace
| Step | What Happens in the Code | Outcome |
|---|---|---|
| 1 | 3rd `POST /api/holds` arrives within the active window for `rl-sess` | `bookingMutationLimiter` inspects timestamps in `buckets` (`server.ts:69`) |
| 2 | `existing.length >= maxRequests` evaluates true | Sets `Retry-After` header and responds `429 RATE_LIMITED` (`server.ts:70–78`) |

#### Conclusion
**Fix Verified** — Excessive booking hold and confirmation attempts are throttled with HTTP `429` and `Retry-After` (covered by integration test 17 in `tests/seatmap.test.ts`).
